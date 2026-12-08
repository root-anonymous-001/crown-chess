const { Chess } = require('chess.js');

const waitingQueues = new Map(); // timeControlId -> Array<playerEntry>
const activeMatches = new Map(); // matchId -> matchState
const onlineUsers = new Map(); // uid -> { socketId, username, elo, photoURL }

function getQueue(timeControlId) {
  if (!waitingQueues.has(timeControlId)) {
    waitingQueues.set(timeControlId, []);
  }
  return waitingQueues.get(timeControlId);
}

function parseTimeControl(tc = '5+0') {
  const [minStr, incStr] = String(tc).split('+');
  const baseMs = Math.max(1, Number(minStr) || 5) * 60 * 1000;
  const incMs = Math.max(0, Number(incStr) || 0) * 1000;
  return { id: tc, baseMs, incMs };
}

function removeFromAllQueues(socketId) {
  for (const [, queue] of waitingQueues.entries()) {
    const idx = queue.findIndex((p) => p.socketId === socketId);
    if (idx !== -1) queue.splice(idx, 1);
  }
}

function registerMatchmaking(io, onRegisterPlayer) {
  io.on('connection', (socket) => {
    socket.on('presence:register', ({ uid, username, elo, photoURL, email, skillLabel, country, avatarEmoji }) => {
      if (!uid) return;
      socket.data.uid = uid;
      socket.data.username = username || 'Player';
      socket.data.elo = Number(elo) || 400;
      const entry = {
        socketId: socket.id,
        uid,
        username: socket.data.username,
        elo: socket.data.elo,
        photoURL: photoURL || null,
        email: email || '',
        skillLabel: skillLabel || 'Player',
        country: country || '🇮🇳 India',
        avatarEmoji: avatarEmoji || '♟️',
      };
      onlineUsers.set(uid, entry);
      if (typeof onRegisterPlayer === 'function') onRegisterPlayer(entry);
      socket.join(`user:${uid}`);
    });

    socket.on('matchmaking:join', ({ uid, username, elo, photoURL, timeControl = '5+0', preferredColor = 'random', rated = true, eloRange = 'any' }) => {
      removeFromAllQueues(socket.id);
      const tc = parseTimeControl(timeControl);
      const queueKey = `${tc.id}_${rated ? 'rated' : 'casual'}`;
      const queue = getQueue(queueKey);

      const playerElo = Number(elo) || 400;
      const maxDiff = eloRange === '100' ? 120 : eloRange === '250' ? 280 : Infinity;
      // Find closest compatible opponent in Elo
      let bestIdx = -1;
      let bestDiff = Infinity;
      for (let i = 0; i < queue.length; i++) {
        if (queue[i].uid === uid) continue;
        const diff = Math.abs(queue[i].elo - playerElo);
        if (diff <= maxDiff && diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }

      if (bestIdx !== -1) {
        const opponent = queue.splice(bestIdx, 1)[0];
        const matchId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        let whiteFirst = Math.random() >= 0.5;
        if (preferredColor === 'w' && opponent.preferredColor !== 'w') whiteFirst = true;
        else if (preferredColor === 'b' && opponent.preferredColor !== 'b') whiteFirst = false;
        else if (opponent.preferredColor === 'w') whiteFirst = false;
        else if (opponent.preferredColor === 'b') whiteFirst = true;
        const white = whiteFirst
          ? { uid, username, elo: playerElo, photoURL, socketId: socket.id }
          : opponent;
        const black = whiteFirst
          ? opponent
          : { uid, username, elo: playerElo, photoURL, socketId: socket.id };

        const matchState = {
          matchId,
          timeControl: tc.id,
          rated: Boolean(rated),
          baseMs: tc.baseMs,
          incMs: tc.incMs,
          chess: new Chess(),
          white,
          black,
          whiteTimeMs: tc.baseMs,
          blackTimeMs: tc.baseMs,
          lastMoveAt: Date.now(),
          moves: [],
          status: 'active',
          disconnectTimers: { w: null, b: null },
        };
        activeMatches.set(matchId, matchState);

        const whiteSock = io.sockets.sockets.get(white.socketId);
        const blackSock = io.sockets.sockets.get(black.socketId);
        whiteSock?.join(`match:${matchId}`);
        blackSock?.join(`match:${matchId}`);

        const payloadBase = {
          matchId,
          timeControl: tc.id,
          rated: Boolean(rated),
          baseMs: tc.baseMs,
          incMs: tc.incMs,
          fen: matchState.chess.fen(),
          white: { uid: white.uid, username: white.username, elo: white.elo, photoURL: white.photoURL },
          black: { uid: black.uid, username: black.username, elo: black.elo, photoURL: black.photoURL },
        };

        io.to(white.socketId).emit('matchmaking:found', { ...payloadBase, myColor: 'w' });
        io.to(black.socketId).emit('matchmaking:found', { ...payloadBase, myColor: 'b' });
      } else {
        queue.push({
          uid: uid || socket.id,
          username: username || 'Player',
          elo: playerElo,
          photoURL: photoURL || null,
          preferredColor,
          socketId: socket.id,
          joinedAt: Date.now(),
        });
        socket.emit('matchmaking:searching', { timeControl: tc.id, rated: Boolean(rated), queueSize: queue.length });
      }
    });

    socket.on('matchmaking:leave', () => {
      removeFromAllQueues(socket.id);
      socket.emit('matchmaking:left');
    });

    socket.on('match:join', ({ matchId, color }) => {
      if (!matchId) return;
      socket.join(`match:${matchId}`);
      const match = activeMatches.get(matchId);
      if (match && match.status === 'active') {
        const side = color || (match.white.uid === socket.data.uid ? 'w' : match.black.uid === socket.data.uid ? 'b' : null);
        if (side) {
          if (side === 'w') match.white.socketId = socket.id;
          else match.black.socketId = socket.id;
          if (match.disconnectTimers[side]) {
            clearTimeout(match.disconnectTimers[side]);
            match.disconnectTimers[side] = null;
          }
          socket.to(`match:${matchId}`).emit('match:opponent_online', { matchId, side });
        }
      }
    });

    socket.on('match:heartbeat', ({ matchId }) => {
      const match = activeMatches.get(matchId);
      if (!match || match.status !== 'active') return;
      const side = match.white.socketId === socket.id || match.white.uid === socket.data.uid ? 'w' : 'b';
      if (match.disconnectTimers[side]) {
        clearTimeout(match.disconnectTimers[side]);
        match.disconnectTimers[side] = null;
        socket.to(`match:${matchId}`).emit('match:opponent_online', { matchId, side });
      }
    });

    socket.on('match:move', ({ matchId, from, to, promotion }) => {
      const match = activeMatches.get(matchId);
      if (!match || match.status !== 'active') return;

      const turn = match.chess.turn();
      const now = Date.now();
      const elapsed = Math.max(0, now - match.lastMoveAt);

      if (turn === 'w') {
        match.whiteTimeMs = Math.max(0, match.whiteTimeMs - elapsed + match.incMs);
      } else {
        match.blackTimeMs = Math.max(0, match.blackTimeMs - elapsed + match.incMs);
      }

      try {
        const move = match.chess.move({ from, to, promotion: promotion || 'q' });
        if (!move) return;
        match.lastMoveAt = now;
        match.moves.push({
          san: move.san,
          from: move.from,
          to: move.to,
          fen: match.chess.fen(),
        });

        let result = null;
        if (match.chess.isGameOver()) {
          match.status = 'finished';
          if (match.chess.isCheckmate()) {
            result = { winner: turn, reason: 'Checkmate' };
          } else if (match.chess.isStalemate()) {
            result = { winner: 'draw', reason: 'Stalemate' };
          } else {
            result = { winner: 'draw', reason: 'Draw' };
          }
        }

        io.to(`match:${matchId}`).emit('match:moved', {
          matchId,
          move,
          fen: match.chess.fen(),
          whiteTimeMs: match.whiteTimeMs,
          blackTimeMs: match.blackTimeMs,
          turn: match.chess.turn(),
          result,
        });
      } catch {
        socket.emit('match:invalid', { matchId });
      }
    });

    socket.on('match:resign', ({ matchId, color }) => {
      const match = activeMatches.get(matchId);
      if (!match) return;
      match.status = 'finished';
      const winner = color === 'w' ? 'b' : 'w';
      io.to(`match:${matchId}`).emit('match:ended', {
        matchId,
        winner,
        reason: 'Resignation',
      });
    });

    socket.on('match:draw_offer', ({ matchId, fromUid }) => {
      socket.to(`match:${matchId}`).emit('match:draw_offered', { matchId, fromUid });
    });

    socket.on('match:draw_accept', ({ matchId }) => {
      const match = activeMatches.get(matchId);
      if (match) match.status = 'finished';
      io.to(`match:${matchId}`).emit('match:ended', {
        matchId,
        winner: 'draw',
        reason: 'Agreement',
      });
    });

    // In-Game Real-Time Text Chat Relay
    socket.on('match:chat', ({ id, matchId, senderUid, senderName, text, createdAt }) => {
      if (!matchId || !text) return;
      socket.to(`match:${matchId}`).emit('match:chatted', {
        id: id || `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        matchId,
        senderUid,
        senderName,
        text: String(text).slice(0, 400),
        createdAt: createdAt || Date.now(),
      });
    });

    // Real-time Voice Chat Request + WebRTC Signaling
    socket.on('voice:request', ({ matchId, fromUid, fromName }) => {
      socket.to(`match:${matchId}`).emit('voice:requested', { matchId, fromUid, fromName });
    });

    socket.on('voice:accept', ({ matchId, byUid }) => {
      socket.to(`match:${matchId}`).emit('voice:accepted', { matchId, byUid });
    });

    socket.on('voice:decline', ({ matchId, byUid }) => {
      socket.to(`match:${matchId}`).emit('voice:declined', { matchId, byUid });
    });

    socket.on('voice:signal', ({ matchId, signal, fromUid }) => {
      socket.to(`match:${matchId}`).emit('voice:signal', { matchId, signal, fromUid });
    });

    socket.on('voice:end', ({ matchId, byUid }) => {
      socket.to(`match:${matchId}`).emit('voice:ended', { matchId, byUid });
    });

    // Direct Friend Challenge Relay
    socket.on('challenge:send', ({ toUid, fromUser, timeControl }) => {
      io.to(`user:${toUid}`).emit('challenge:received', { fromUser, timeControl, at: Date.now() });
    });

    socket.on('disconnect', () => {
      removeFromAllQueues(socket.id);
      if (socket.data.uid) {
        const entry = onlineUsers.get(socket.data.uid);
        if (entry && entry.socketId === socket.id) {
          onlineUsers.delete(socket.data.uid);
        }
      }
      // Start 45-second auto-abort / auto-resign countdown for any active match
      for (const [mId, match] of activeMatches.entries()) {
        if (match.status !== 'active') continue;
        let dcSide = null;
        if (match.white.socketId === socket.id) dcSide = 'w';
        else if (match.black.socketId === socket.id) dcSide = 'b';
        if (!dcSide || match.disconnectTimers[dcSide]) continue;

        io.to(`match:${mId}`).emit('match:opponent_offline', { matchId: mId, side: dcSide, graceSec: 45 });
        match.disconnectTimers[dcSide] = setTimeout(() => {
          if (match.status !== 'active') return;
          match.status = 'finished';
          const isAbort = match.moves.length < 2;
          io.to(`match:${mId}`).emit('match:ended', {
            matchId: mId,
            winner: isAbort ? 'draw' : dcSide === 'w' ? 'b' : 'w',
            reason: isAbort ? 'Match Aborted (45s Offline)' : 'Opponent Disconnected (45s)',
          });
        }, 45000);
      }
    });
  });
}

module.exports = { registerMatchmaking };
