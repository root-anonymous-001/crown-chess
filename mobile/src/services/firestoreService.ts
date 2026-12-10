import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { createInitialStats, getSkillTierForElo, SKILL_TIERS } from '../config/constants';
import { registerPlayerDirectoryEntry, searchPlayersFromServer, acceptFriendshipOnServer, fetchFriendsFromServer } from './apiService';

function stripUndefined<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((v) => stripUndefined(v)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return input;
}

function syncPublicPlayerCard(profile: UserProfile) {
  if (!profile.uid || profile.uid.startsWith('guest_')) return;
  const publicCard = stripUndefined({
    uid: profile.uid,
    username: profile.username,
    usernameLower: (profile.username || '').toLowerCase(),
    emailLower: (profile.email || '').toLowerCase(),
    elo: profile.elo,
    photoURL: profile.photoURL || null,
    skillLabel: profile.skillLabel,
    bio: profile.bio || '',
    country: profile.country || '🇮🇳 India',
    avatarEmoji: profile.avatarEmoji || '♟️',
    updatedAt: Date.now(),
  });
  setDoc(doc(db, 'public_players', profile.uid), publicCard, { merge: true }).catch(() => {});
  registerPlayerDirectoryEntry({
    uid: profile.uid,
    username: profile.username,
    email: profile.email,
    elo: profile.elo,
    photoURL: profile.photoURL || null,
    skillLabel: profile.skillLabel,
    bio: profile.bio,
    country: profile.country,
    avatarEmoji: profile.avatarEmoji,
  }).catch(() => {});
}
import {
  AppNotification,
  BrilliantMoment,
  ChatMessage,
  DemotionRecord,
  FriendContact,
  MatchRecord,
  PlacementTestRecord,
  TimeCategory,
  UserProfile,
} from '../types/chess';

const LOCAL_MATCHES_KEY = 'crownchess_matches_v1_';
const LOCAL_BRILLIANT_KEY = 'crownchess_brilliant_v1_';
const LOCAL_PROFILE_KEY = 'crownchess_profile_v1_';

// Instant RAM cache so View All Stats & tab switches open in <1ms without blocking on Firestore/disk
const MATCHES_MEM_CACHE = new Map<string, { rows: MatchRecord[]; fetchedAt: number }>();

export function getCachedMatchesFromMemory(uid: string): MatchRecord[] {
  return MATCHES_MEM_CACHE.get(uid)?.rows || [];
}

export function computeEloDelta(playerElo: number, opponentElo: number, score: 1 | 0.5 | 0): number {
  const expected = 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
  const k = playerElo < 1800 ? 32 : playerElo < 2400 ? 24 : 16;
  return Math.round(k * (score - expected));
}

export async function getOrCreateUserProfile({
  uid,
  email,
  displayName,
  photoURL,
}: {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
}): Promise<UserProfile> {
  const isGuest = uid.startsWith('guest_');
  if (!isGuest) {
    try {
      const ref = doc(db, 'users', uid);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data() as UserProfile;
        const knownGooglePhoto = photoURL || data.googlePhotoURL || null;
        const resolvedPhoto = data.customAvatarChosen ? data.photoURL || null : knownGooglePhoto || data.photoURL || null;
        const normalized: UserProfile = {
          ...data,
          email: email || data.email || '',
          googlePhotoURL: knownGooglePhoto,
          photoURL: resolvedPhoto,
          username:
            data.username && data.username !== 'Chess Player'
              ? data.username
              : displayName || data.username || email.split('@')[0] || 'Chess Player',
          firstThreeResults: Array.isArray(data.firstThreeResults) ? data.firstThreeResults : [],
          demotionHistory: Array.isArray(data.demotionHistory) ? data.demotionHistory : [],
        };
        if (
          resolvedPhoto !== data.photoURL ||
          knownGooglePhoto !== data.googlePhotoURL ||
          (email && email !== data.email) ||
          normalized.username !== data.username
        ) {
          setDoc(
            ref,
            {
              email: normalized.email,
              photoURL: normalized.photoURL,
              googlePhotoURL: normalized.googlePhotoURL,
              username: normalized.username,
            },
            { merge: true }
          ).catch(() => {});
        }
        await AsyncStorage.setItem(`${LOCAL_PROFILE_KEY}${uid}`, JSON.stringify(normalized));
        syncPublicPlayerCard(normalized);
        return normalized;
      }
    } catch {}
  }

  const cached = await AsyncStorage.getItem(`${LOCAL_PROFILE_KEY}${uid}`);
  if (cached) {
    const parsed = JSON.parse(cached) as UserProfile;
    return {
      ...parsed,
      firstThreeResults: Array.isArray(parsed.firstThreeResults) ? parsed.firstThreeResults : [],
      demotionHistory: Array.isArray(parsed.demotionHistory) ? parsed.demotionHistory : [],
    };
  }

  const starter = SKILL_TIERS[0];
  const fresh: UserProfile = {
    uid,
    username: displayName || email.split('@')[0] || 'DesiGrandmaster',
    email,
    photoURL,
    googlePhotoURL: photoURL,
    customAvatarChosen: false,
    bio: 'Grinding Elo & spotting Brilliant moves!',
    country: '🇮🇳 India',
    avatarEmoji: '♟️',
    skillTierId: starter.id,
    skillLabel: starter.label,
    elo: starter.elo,
    onboarded: false,
    pendingPlacementTest: null,
    placementTest: null,
    firstThreeResults: [],
    demotedToBeginner: false,
    demotionHistory: [],
    friends: [],
    createdAt: Date.now(),
    stats: createInitialStats(starter.elo),
  };

  await AsyncStorage.setItem(`${LOCAL_PROFILE_KEY}${uid}`, JSON.stringify(fresh));
  if (!isGuest) {
    try {
      await setDoc(doc(db, 'users', uid), stripUndefined(fresh), { merge: true });
      syncPublicPlayerCard(fresh);
      await addDoc(collection(db, 'users', uid, 'notifications'), {
        type: 'system',
        title: 'Taaza Tournament Alert: FIDE World Circuit & Grand Swiss 🏆',
        body: 'Bhai! Indian GMs (Gukesh, Praggnanandhaa, Arjun) super-events me dhoom macha rahe hain—Home tab me Taaza Chess Gyaan & Events zaroor padhna!',
        status: 'unread',
        createdAt: Date.now(),
      });
    } catch {}
  }
  return fresh;
}

export async function recordPuzzleSolvedInProfile(
  profile: UserProfile,
  solvedCount: number,
  currentStreak: number
): Promise<UserProfile> {
  const prevBest = profile.stats.puzzleBestStreak || 0;
  const updated: UserProfile = {
    ...profile,
    stats: {
      ...profile.stats,
      puzzlesSolved: Math.max(profile.stats.puzzlesSolved || 0, solvedCount),
      puzzleBestStreak: Math.max(prevBest, currentStreak),
    },
  };
  await AsyncStorage.setItem(`${LOCAL_PROFILE_KEY}${profile.uid}`, JSON.stringify(updated));
  if (!profile.uid.startsWith('guest_')) {
    try {
      await setDoc(doc(db, 'users', profile.uid), updated, { merge: true });
    } catch {}
  }
  return updated;
}

export async function completeOnboarding(uid: string, skillTierId: string): Promise<UserProfile | null> {
  const tier = SKILL_TIERS.find((t) => t.id === skillTierId) || SKILL_TIERS[0];
  const cached = await AsyncStorage.getItem(`${LOCAL_PROFILE_KEY}${uid}`);
  const current: UserProfile | null = cached ? JSON.parse(cached) : null;
  if (!current) return null;

  // Agar user Intermediate (400) se upar ka level chunta hai, toh sachai check karne ke liye Test Match mandatory!
  const needsTest = tier.elo > 400;

  const updated: UserProfile = {
    ...current,
    skillTierId: tier.id,
    skillLabel: tier.label,
    elo: tier.elo,
    onboarded: true,
    pendingPlacementTest: needsTest
      ? {
          claimedTierId: tier.id,
          claimedLabel: tier.label,
          claimedElo: tier.elo,
        }
      : null,
    firstThreeResults: [],
    demotedToBeginner: false,
    stats: createInitialStats(tier.elo),
  };

  await AsyncStorage.setItem(`${LOCAL_PROFILE_KEY}${uid}`, JSON.stringify(updated));
  if (!uid.startsWith('guest_')) {
    try {
      await setDoc(doc(db, 'users', uid), updated, { merge: true });
    } catch {}
  }
  return updated;
}

export async function completePlacementTest(
  profile: UserProfile,
  outcome: {
    result: 'win' | 'loss' | 'draw';
    accuracy: number;
    movesSan: string[];
    reason: string;
  }
): Promise<{ updatedProfile: UserProfile; testRecord: PlacementTestRecord }> {
  const claimed = profile.pendingPlacementTest || {
    claimedTierId: profile.skillTierId,
    claimedLabel: profile.skillLabel,
    claimedElo: profile.elo,
  };

  // Pass agar match jeeta, draw kiya, ya kam se kam 24 half-moves tak 68%+ accuracy se takkar di
  const passed =
    outcome.result === 'win' ||
    outcome.result === 'draw' ||
    (outcome.movesSan.length >= 24 && outcome.accuracy >= 68);

  let assignedTier = SKILL_TIERS.find((t) => t.id === claimed.claimedTierId) || SKILL_TIERS[2];
  if (!passed) {
    if (claimed.claimedElo >= 1400 && outcome.accuracy >= 52) {
      assignedTier = SKILL_TIERS.find((t) => t.id === 'advanced') || SKILL_TIERS[3]; // 700
    } else if (outcome.accuracy >= 36) {
      assignedTier = SKILL_TIERS.find((t) => t.id === 'intermediate') || SKILL_TIERS[2]; // 400
    } else {
      assignedTier = SKILL_TIERS[0]; // 200 Beginner
    }
  }

  const testRecord: PlacementTestRecord = {
    claimedTierId: claimed.claimedTierId,
    claimedLabel: claimed.claimedLabel,
    claimedElo: claimed.claimedElo,
    passed,
    result: outcome.result,
    assignedTierId: assignedTier.id,
    assignedLabel: assignedTier.label,
    assignedElo: assignedTier.elo,
    accuracy: outcome.accuracy,
    movesCount: outcome.movesSan.length,
    testedAt: Date.now(),
  };

  const updatedProfile: UserProfile = {
    ...profile,
    skillTierId: assignedTier.id,
    skillLabel: assignedTier.label,
    elo: assignedTier.elo,
    pendingPlacementTest: null,
    placementTest: testRecord,
    firstThreeResults: [],
    stats: createInitialStats(assignedTier.elo),
  };

  await AsyncStorage.setItem(`${LOCAL_PROFILE_KEY}${profile.uid}`, JSON.stringify(updatedProfile));
  if (!profile.uid.startsWith('guest_')) {
    try {
      await setDoc(doc(db, 'users', profile.uid), updatedProfile, { merge: true });
      await sendNotification(profile.uid, {
        type: 'system',
        title: passed ? 'Sachai Test Paas! 🔥' : 'Level Calibrate Ho Gaya 🎯',
        body: passed
          ? `Kadak! Tumne ${claimed.claimedLabel} (${claimed.claimedElo} Elo) prove kar diya!`
          : `Test match me ${outcome.accuracy}% accuracy rahi. Tumhara starting level ${assignedTier.label} (${assignedTier.elo} Elo) set kiya gaya hai.`,
        status: 'unread',
      });
    } catch {}
  }

  return { updatedProfile, testRecord };
}

export async function saveMatchAndUpdateStats(
  profile: UserProfile,
  matchInput: Omit<MatchRecord, 'id' | 'eloBefore' | 'eloAfter' | 'eloDelta' | 'createdAt'> & {
    brilliantMoments?: Omit<BrilliantMoment, 'id' | 'matchId' | 'createdAt'>[];
  }
): Promise<{ updatedProfile: UserProfile; savedMatch: MatchRecord; demotionTriggered: boolean }> {
  const isUnrated = matchInput.isRated === false;
  const score: 1 | 0.5 | 0 = matchInput.result === 'win' ? 1 : matchInput.result === 'draw' ? 0.5 : 0;
  const modeKey: TimeCategory = matchInput.mode;
  const modeBefore = profile.stats.byMode[modeKey];
  const eloBefore = modeBefore.rating || profile.elo;
  const eloDelta = isUnrated ? 0 : computeEloDelta(eloBefore, matchInput.opponentElo, score);
  const modeAfterRating = Math.max(100, Math.min(3500, eloBefore + eloDelta));

  const overallDelta = isUnrated ? 0 : matchInput.isBot ? Math.round(eloDelta * 0.35) : eloDelta;
  let newOverallElo = Math.max(100, Math.min(3500, profile.elo + overallDelta));
  let tier = getSkillTierForElo(newOverallElo);

  const playerAcc = matchInput.playerColor === 'w' ? matchInput.whiteAccuracy : matchInput.blackAccuracy;
  const prevTotal = profile.stats.totalGames;
  const newTotal = prevTotal + 1;
  const newAvgAcc =
    playerAcc > 0
      ? Number(((profile.stats.avgAccuracy * prevTotal + playerAcc) / newTotal).toFixed(1))
      : profile.stats.avgAccuracy;

  const nextStreak = matchInput.result === 'win' ? profile.stats.currentStreak + 1 : 0;
  const newBrilliantCount = profile.stats.brilliantCount + (matchInput.brilliantMovesCount || 0);

  // Track first 3 non-placement matches for Intermediate+ auto-demotion rule
  const existingFirstThree = Array.isArray(profile.firstThreeResults) ? profile.firstThreeResults : [];
  const nextFirstThree =
    !matchInput.isPlacementTest && existingFirstThree.length < 3
      ? [...existingFirstThree, matchInput.result]
      : existingFirstThree;

  let demotionTriggered = false;
  let nextDemotedFlag = Boolean(profile.demotedToBeginner);
  const nextDemotionHistory: DemotionRecord[] = [...(profile.demotionHistory || [])];

  const startedIntermediateOrAbove = profile.elo >= 400 || profile.skillTierId !== 'beginner';
  if (
    !matchInput.isPlacementTest &&
    !nextDemotedFlag &&
    startedIntermediateOrAbove &&
    nextFirstThree.length === 3 &&
    nextFirstThree.every((r) => r === 'loss')
  ) {
    // 3 lagataar losses -> Beginner level at exact 200 - 15 = 185 Elo!
    demotionTriggered = true;
    nextDemotedFlag = true;
    nextDemotionHistory.push({
      fromTier: profile.skillLabel,
      fromElo: newOverallElo,
      toTier: 'Beginner',
      toElo: 185,
      reason: 'Lagataar pehle 3 matches haarne par Beginner (200 - 15 = 185 Elo) par demote',
      at: Date.now(),
    });
    newOverallElo = 185;
    tier = SKILL_TIERS[0];
  }

  const nextByMode = {
    ...profile.stats.byMode,
    [modeKey]: {
      games: modeBefore.games + 1,
      wins: modeBefore.wins + (matchInput.result === 'win' ? 1 : 0),
      losses: modeBefore.losses + (matchInput.result === 'loss' ? 1 : 0),
      draws: modeBefore.draws + (matchInput.result === 'draw' ? 1 : 0),
      rating: demotionTriggered ? 185 : modeAfterRating,
      peakRating: Math.max(modeBefore.peakRating, modeAfterRating),
    },
  };

  if (demotionTriggered) {
    (['bullet', 'blitz', 'rapid', 'bot'] as TimeCategory[]).forEach((k) => {
      nextByMode[k] = { ...nextByMode[k], rating: 185 };
    });
  }

  const updatedProfile: UserProfile = {
    ...profile,
    elo: newOverallElo,
    skillTierId: tier.id,
    skillLabel: tier.label,
    firstThreeResults: nextFirstThree,
    demotedToBeginner: nextDemotedFlag,
    demotionHistory: nextDemotionHistory,
    stats: {
      ...profile.stats,
      totalGames: newTotal,
      wins: profile.stats.wins + (matchInput.result === 'win' ? 1 : 0),
      losses: profile.stats.losses + (matchInput.result === 'loss' ? 1 : 0),
      draws: profile.stats.draws + (matchInput.result === 'draw' ? 1 : 0),
      currentStreak: nextStreak,
      bestStreak: Math.max(profile.stats.bestStreak, nextStreak),
      brilliantCount: newBrilliantCount,
      avgAccuracy: newAvgAcc,
      byMode: nextByMode,
    },
  };

  const matchId = `match_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const { brilliantMoments, ...cleanMatch } = matchInput;
  const savedMatch: MatchRecord = {
    ...cleanMatch,
    id: matchId,
    eloBefore,
    eloAfter: demotionTriggered ? 185 : modeAfterRating,
    eloDelta: demotionTriggered ? 185 - eloBefore : eloDelta,
    createdAt: Date.now(),
  };

  await AsyncStorage.setItem(`${LOCAL_PROFILE_KEY}${profile.uid}`, JSON.stringify(updatedProfile));
  const memExisting = MATCHES_MEM_CACHE.get(profile.uid)?.rows;
  const rawList = memExisting ? null : await AsyncStorage.getItem(`${LOCAL_MATCHES_KEY}${profile.uid}`);
  const existing: MatchRecord[] = memExisting || (rawList ? JSON.parse(rawList) : []);
  const next30 = [savedMatch, ...existing].slice(0, 100);
  MATCHES_MEM_CACHE.set(profile.uid, { rows: next30, fetchedAt: Date.now() });
  await AsyncStorage.setItem(`${LOCAL_MATCHES_KEY}${profile.uid}`, JSON.stringify(next30));

  if (brilliantMoments && brilliantMoments.length > 0) {
    const rawBril = await AsyncStorage.getItem(`${LOCAL_BRILLIANT_KEY}${profile.uid}`);
    const existingBril: BrilliantMoment[] = rawBril ? JSON.parse(rawBril) : [];
    const newItems: BrilliantMoment[] = brilliantMoments.map((b, idx) => ({
      ...b,
      id: `${matchId}_br_${idx}`,
      matchId,
      createdAt: Date.now(),
    }));
    await AsyncStorage.setItem(
      `${LOCAL_BRILLIANT_KEY}${profile.uid}`,
      JSON.stringify([...newItems, ...existingBril].slice(0, 20))
    );
  }

  if (!profile.uid.startsWith('guest_')) {
    try {
      await setDoc(doc(db, 'users', profile.uid), stripUndefined(updatedProfile), { merge: true });
      await setDoc(doc(db, 'users', profile.uid, 'matches', matchId), stripUndefined(savedMatch));
      syncPublicPlayerCard(updatedProfile);
      if (demotionTriggered) {
        await sendNotification(profile.uid, {
          type: 'demotion',
          title: 'Level Demote Alert ⚠️',
          body: 'Bhai lagataar pehle 3 matches haarne par tumhe Beginner (200 - 15 = 185 Elo) par shift kar diya gaya hai. Ab tagda comeback maaro!',
          status: 'unread',
        });
      }
      if (brilliantMoments && brilliantMoments.length > 0) {
        for (let i = 0; i < brilliantMoments.length; i++) {
          const item: BrilliantMoment = {
            ...brilliantMoments[i],
            id: `${matchId}_br_${i}`,
            matchId,
            createdAt: Date.now(),
          };
          await setDoc(doc(db, 'users', profile.uid, 'brilliantMoves', item.id), stripUndefined(item));
        }
      }
    } catch {}
  }

  return { updatedProfile, savedMatch, demotionTriggered };
}

export async function updateMatchAnalysisInStore(uid: string, matchId: string, patch: Partial<MatchRecord>) {
  const mem = MATCHES_MEM_CACHE.get(uid);
  if (mem) {
    MATCHES_MEM_CACHE.set(uid, {
      rows: mem.rows.map((m) => (m.id === matchId ? { ...m, ...patch } : m)),
      fetchedAt: mem.fetchedAt,
    });
  }
  const rawList = await AsyncStorage.getItem(`${LOCAL_MATCHES_KEY}${uid}`);
  if (rawList) {
    const list: MatchRecord[] = JSON.parse(rawList);
    const updated = list.map((m) => (m.id === matchId ? { ...m, ...patch } : m));
    MATCHES_MEM_CACHE.set(uid, { rows: updated, fetchedAt: Date.now() });
    await AsyncStorage.setItem(`${LOCAL_MATCHES_KEY}${uid}`, JSON.stringify(updated));
  }
  if (!uid.startsWith('guest_')) {
    try {
      await setDoc(doc(db, 'users', uid, 'matches', matchId), stripUndefined(patch), { merge: true });
    } catch {}
  }
}

async function fetchMatchesFromFirestoreSafe(uid: string): Promise<MatchRecord[]> {
  try {
    const q = query(collection(db, 'users', uid, 'matches'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MatchRecord);
  } catch {
    try {
      const snap = await getDocs(query(collection(db, 'users', uid, 'matches'), limit(100)));
      return snap.docs
        .map((d) => d.data() as MatchRecord)
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    } catch {
      return [];
    }
  }
}

export async function fetchLast30Matches(uid: string, forceRefresh = false): Promise<MatchRecord[]> {
  const mem = MATCHES_MEM_CACHE.get(uid);
  if (!forceRefresh && mem && Date.now() - mem.fetchedAt < 30000 && mem.rows.length > 0) {
    return mem.rows;
  }

  // Return local AsyncStorage cache IMMEDIATELY (<5ms) so UI & buttons never wait on network!
  const rawLocal = await AsyncStorage.getItem(`${LOCAL_MATCHES_KEY}${uid}`);
  const localRows: MatchRecord[] = rawLocal ? JSON.parse(rawLocal) : [];
  if (localRows.length > 0 && !forceRefresh) {
    MATCHES_MEM_CACHE.set(uid, { rows: localRows, fetchedAt: Date.now() });
    if (!uid.startsWith('guest_')) {
      fetchMatchesFromFirestoreSafe(uid).then((rows) => {
        if (rows.length > 0) {
          MATCHES_MEM_CACHE.set(uid, { rows, fetchedAt: Date.now() });
          AsyncStorage.setItem(`${LOCAL_MATCHES_KEY}${uid}`, JSON.stringify(rows)).catch(() => {});
        }
      });
    }
    return localRows;
  }

  if (!uid.startsWith('guest_')) {
    const rows = await fetchMatchesFromFirestoreSafe(uid);
    if (rows.length > 0) {
      MATCHES_MEM_CACHE.set(uid, { rows, fetchedAt: Date.now() });
      await AsyncStorage.setItem(`${LOCAL_MATCHES_KEY}${uid}`, JSON.stringify(rows));
      return rows;
    }
  }
  MATCHES_MEM_CACHE.set(uid, { rows: localRows, fetchedAt: Date.now() });
  return localRows;
}

export async function fetchBrilliantMoments(uid: string): Promise<BrilliantMoment[]> {
  if (!uid.startsWith('guest_')) {
    try {
      const q = query(
        collection(db, 'users', uid, 'brilliantMoves'),
        orderBy('createdAt', 'desc'),
        limit(12)
      );
      const snap = await getDocs(q);
      const rows = snap.docs.map((d) => d.data() as BrilliantMoment);
      if (rows.length > 0) {
        await AsyncStorage.setItem(`${LOCAL_BRILLIANT_KEY}${uid}`, JSON.stringify(rows));
        return rows;
      }
    } catch {}
  }
  const raw = await AsyncStorage.getItem(`${LOCAL_BRILLIANT_KEY}${uid}`);
  return raw ? (JSON.parse(raw) as BrilliantMoment[]) : [];
}

export function subscribeNotifications(
  uid: string,
  callback: (items: AppNotification[]) => void
): () => void {
  if (uid.startsWith('guest_')) {
    callback([
      {
        id: 'event_alert_local',
        type: 'system',
        title: 'Taaza Tournament Khabar: FIDE Circuit & Super-Events 🏆',
        body: 'Ongoing aur upcoming world chess tournaments me naye opening trends aur Indian GMs ke games dekhne ke liye Home pe Taaza Chess Gyaan padho!',
        status: 'unread',
        createdAt: Date.now(),
      },
      {
        id: 'welcome_local',
        type: 'system',
        title: 'Guest Mode Active',
        body: 'Sign in with Google to sync friends, requests, chat, and cloud Elo.',
        status: 'unread',
        createdAt: Date.now() - 1000,
      },
    ]);
    return () => {};
  }

  const q = query(
    collection(db, 'users', uid, 'notifications'),
    orderBy('createdAt', 'desc'),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ ...(d.data() as Omit<AppNotification, 'id'>), id: d.id }));
      callback(items);
    },
    () => callback([])
  );
}

export async function sendNotification(toUid: string, payload: Omit<AppNotification, 'id' | 'createdAt'>) {
  if (toUid.startsWith('guest_')) return;
  await addDoc(collection(db, 'users', toUid, 'notifications'), {
    ...payload,
    createdAt: Date.now(),
  });
}

export async function respondToNotification(
  uid: string,
  notification: AppNotification,
  action: 'accepted' | 'declined' | 'read'
): Promise<string[]> {
  if (uid.startsWith('guest_')) return [];
  const addedFriends: string[] = [];
  try {
    await setDoc(doc(db, 'users', uid, 'notifications', notification.id), { status: action }, { merge: true });
    if (action === 'accepted' && notification.type === 'friend_request' && notification.fromUid) {
      const pairId = [uid, notification.fromUid].sort().join('__');
      addedFriends.push(notification.fromUid);
      // 1. Update my own Firestore user doc & local cache immediately
      await setDoc(doc(db, 'users', uid), { friends: arrayUnion(notification.fromUid) }, { merge: true }).catch(() => {});
      const rawLocal = await AsyncStorage.getItem(`${LOCAL_PROFILE_KEY}${uid}`).catch(() => null);
      if (rawLocal) {
        try {
          const parsed = JSON.parse(rawLocal) as UserProfile;
          const merged = [...new Set([...(parsed.friends || []), notification.fromUid])];
          await AsyncStorage.setItem(`${LOCAL_PROFILE_KEY}${uid}`, JSON.stringify({ ...parsed, friends: merged }));
        } catch {}
      }
      // 2. Write shared friendship doc + update sender doc + Render server directory
      await setDoc(
        doc(db, 'friendships', pairId),
        { pairId, users: [uid, notification.fromUid], createdAt: Date.now() },
        { merge: true }
      ).catch(() => {});
      await updateDoc(doc(db, 'users', notification.fromUid), { friends: arrayUnion(uid) }).catch(() => {});
      await acceptFriendshipOnServer(uid, notification.fromUid).catch(() => {});
      // 3. Merge any prior in-game chats now that both are mutual friends!
      await syncMatchChatsIntoFriendThread(uid, notification.fromUid).catch(() => {});
      // 4. Send back notification with type 'friend_accepted' so sender auto-adds us on snapshot!
      await sendNotification(notification.fromUid, {
        type: 'friend_accepted' as any,
        title: 'Friend Request Accepted! 🤝',
        body: 'Tumhari friend request accept ho gayi! Chat -> Friends me jakar direct baat ya challenge karo.',
        fromUid: uid,
        status: 'unread',
      }).catch(() => {});
    }
  } catch {}
  return addedFriends;
}

export async function recordMatchChatMessage(
  myUid: string,
  oppUid: string,
  text: string,
  isMutualFriend: boolean
) {
  if (!myUid || !oppUid || myUid.startsWith('guest_') || oppUid.startsWith('guest_') || oppUid.includes('bot')) {
    return;
  }
  const threadId = getChatThreadId(myUid, oppUid);
  const payload: Omit<ChatMessage, 'id'> = {
    senderUid: myUid,
    text,
    type: 'text',
    createdAt: Date.now(),
  };
  if (isMutualFriend) {
    // Directly sync to Friend Chat ONLY when mutually added as friends!
    addDoc(collection(db, 'chats', threadId, 'messages'), payload).catch(() => {});
    return;
  }
  // Otherwise store privately per pair so if they become friends AFTER the match, chats merge seamlessly!
  const key = `crownchess_mchat_${threadId}`;
  try {
    const raw = await AsyncStorage.getItem(key);
    const list = raw ? JSON.parse(raw) : [];
    await AsyncStorage.setItem(key, JSON.stringify([...list.slice(-40), payload]));
    await addDoc(collection(db, 'match_chats', threadId, 'messages'), payload).catch(() => {});
  } catch {}
}

export async function syncMatchChatsIntoFriendThread(uidA: string, uidB: string) {
  if (!uidA || !uidB || uidA.startsWith('guest_') || uidB.startsWith('guest_')) return;
  const threadId = getChatThreadId(uidA, uidB);
  const syncedKey = `crownchess_mchat_synced_${threadId}`;
  try {
    const localKey = `crownchess_mchat_${threadId}`;
    const localRaw = await AsyncStorage.getItem(localKey);
    const localMsgs: Array<Omit<ChatMessage, 'id'>> = localRaw ? JSON.parse(localRaw) : [];

    const remoteSnap = await getDocs(query(collection(db, 'match_chats', threadId, 'messages'), limit(40))).catch(() => null);
    const remoteMsgs: Array<{ id?: string } & Omit<ChatMessage, 'id'>> = remoteSnap
      ? remoteSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
      : [];

    const alreadySyncedRaw = await AsyncStorage.getItem(syncedKey);
    const alreadySynced: string[] = alreadySyncedRaw ? JSON.parse(alreadySyncedRaw) : [];
    const seenSet = new Set(alreadySynced);

    const combined = [...localMsgs, ...remoteMsgs].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    for (const m of combined) {
      const sig = `${m.senderUid}_${m.createdAt}_${m.text}`;
      if (seenSet.has(sig)) continue;
      seenSet.add(sig);
      await addDoc(collection(db, 'chats', threadId, 'messages'), {
        senderUid: m.senderUid,
        text: m.text,
        type: 'text',
        createdAt: m.createdAt || Date.now(),
      }).catch(() => {});
    }
    await AsyncStorage.removeItem(localKey).catch(() => {});
    await AsyncStorage.setItem(syncedKey, JSON.stringify([...seenSet].slice(-80)));
  } catch {}
}

export async function fetchUserProfileById(uid: string): Promise<UserProfile | null> {
  if (!uid || uid.startsWith('guest_')) return null;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) return snap.data() as UserProfile;
  } catch {}
  try {
    const pSnap = await getDoc(doc(db, 'public_players', uid));
    if (pSnap.exists()) return pSnap.data() as any;
  } catch {}
  return null;
}

export async function updateUserProfileDetails(
  profile: UserProfile,
  patch: {
    username?: string;
    bio?: string;
    country?: string;
    avatarEmoji?: string;
    photoURL?: string | null;
    customAvatarChosen?: boolean;
  }
): Promise<UserProfile> {
  const cleanName = (patch.username ?? profile.username).trim() || profile.username;
  const updated: UserProfile = {
    ...profile,
    username: cleanName,
    bio: patch.bio !== undefined ? patch.bio.trim() : profile.bio,
    country: patch.country !== undefined ? patch.country : profile.country,
    avatarEmoji: patch.avatarEmoji !== undefined ? patch.avatarEmoji : profile.avatarEmoji,
    photoURL: patch.photoURL !== undefined ? patch.photoURL : profile.photoURL,
    customAvatarChosen:
      patch.customAvatarChosen !== undefined ? patch.customAvatarChosen : profile.customAvatarChosen,
  };
  await AsyncStorage.setItem(`${LOCAL_PROFILE_KEY}${profile.uid}`, JSON.stringify(updated));
  if (!profile.uid.startsWith('guest_')) {
    try {
      await setDoc(doc(db, 'users', profile.uid), stripUndefined(updated), { merge: true });
      syncPublicPlayerCard(updated);
    } catch {}
  }
  return updated;
}

export async function searchUsers(searchTerm: string, currentUid: string): Promise<FriendContact[]> {
  if (currentUid.startsWith('guest_')) return [];
  const trimmed = searchTerm.trim().toLowerCase();
  const byUid = new Map<string, FriendContact>();

  const collectSnapshot = (snapDocs: any[]) => {
    for (const d of snapDocs) {
      const u = d.data() as any;
      if (!u?.uid || u.uid === currentUid) continue;
      const matches =
        !trimmed ||
        String(u.username || '').toLowerCase().includes(trimmed) ||
        String(u.usernameLower || '').includes(trimmed) ||
        String(u.email || '').toLowerCase().includes(trimmed) ||
        String(u.emailLower || '').includes(trimmed);
      if (!matches) continue;
      if (!byUid.has(u.uid)) {
        byUid.set(u.uid, {
          uid: u.uid,
          username: u.username || 'Chess Player',
          elo: Number(u.elo || 400),
          photoURL: u.photoURL || null,
          skillLabel: u.skillLabel || 'Player',
          bio: u.bio || '',
          country: u.country || '🇮🇳 India',
          avatarEmoji: u.avatarEmoji || '♟️',
        });
      }
    }
  };

  // Query public_players, users collection, AND Render player directory in parallel!
  const [pubRes, usersRes, srvRes] = await Promise.all([
    getDocs(query(collection(db, 'public_players'), limit(80))).catch(() => null),
    getDocs(query(collection(db, 'users'), limit(80))).catch(() => null),
    searchPlayersFromServer(searchTerm, currentUid).catch(() => []),
  ]);

  if (pubRes) collectSnapshot(pubRes.docs);
  if (usersRes) collectSnapshot(usersRes.docs);
  for (const s of srvRes) {
    if (s?.uid && s.uid !== currentUid && !byUid.has(s.uid)) {
      byUid.set(s.uid, {
        uid: s.uid,
        username: s.username,
        elo: s.elo,
        photoURL: s.photoURL || null,
        skillLabel: s.skillLabel,
        bio: s.bio,
        country: s.country,
        avatarEmoji: s.avatarEmoji,
      });
    }
  }

  return [...byUid.values()].slice(0, 20);
}

export async function fetchFriendsList(friendUids: string[], currentUid?: string): Promise<FriendContact[]> {
  const uidSet = new Set<string>((friendUids || []).filter((id) => id && !id.startsWith('guest_')));
  const resultsMap = new Map<string, FriendContact>();

  if (currentUid && !currentUid.startsWith('guest_')) {
    const [fsSnap, srvRes] = await Promise.all([
      getDocs(query(collection(db, 'friendships'), where('users', 'array-contains', currentUid))).catch(() => null),
      fetchFriendsFromServer(currentUid).catch(() => ({ friendUids: [], players: [] })),
    ]);

    if (fsSnap) {
      for (const d of fsSnap.docs) {
        const users: string[] = d.data()?.users || [];
        for (const u of users) {
          if (u && u !== currentUid && !u.startsWith('guest_')) uidSet.add(u);
        }
      }
    }
    for (const fid of srvRes.friendUids || []) {
      if (fid && fid !== currentUid) uidSet.add(fid);
    }
    for (const sp of srvRes.players || []) {
      if (sp?.uid && sp.uid !== currentUid && !resultsMap.has(sp.uid)) {
        resultsMap.set(sp.uid, {
          uid: sp.uid,
          username: sp.username,
          elo: sp.elo,
          photoURL: sp.photoURL || null,
          skillLabel: sp.skillLabel || 'Player',
          bio: sp.bio || '',
          country: sp.country || '🇮🇳 India',
          avatarEmoji: sp.avatarEmoji || '♟️',
        });
      }
    }

    // Also pull friend_accepted notifications so sender sees friends even before rules update
    try {
      const nSnap = await getDocs(
        query(collection(db, 'users', currentUid, 'notifications'), orderBy('createdAt', 'desc'), limit(40))
      );
      for (const nd of nSnap.docs) {
        const nData = nd.data() as any;
        if ((nData?.type === 'friend_accepted' || (nData?.type === 'system' && String(nData?.title || '').includes('Dost Ban Gaye'))) && nData?.fromUid) {
          uidSet.add(nData.fromUid);
        }
        if (nData?.type === 'friend_request' && nData?.status === 'accepted' && nData?.fromUid) {
          uidSet.add(nData.fromUid);
        }
      }
    } catch {}
  }

  const allIds = [...uidSet];
  for (let chunkStart = 0; chunkStart < allIds.length; chunkStart += 10) {
    const slice = allIds.slice(chunkStart, chunkStart + 10);
    if (slice.length === 0) break;
    const [uSnap, pSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), where('uid', 'in', slice))).catch(() => null),
      getDocs(query(collection(db, 'public_players'), where('uid', 'in', slice))).catch(() => null),
    ]);
    for (const snap of [pSnap, uSnap]) {
      if (!snap) continue;
      for (const d of snap.docs) {
        const u = d.data() as any;
        if (!u?.uid) continue;
        resultsMap.set(u.uid, {
          uid: u.uid,
          username: u.username || 'Chess Player',
          elo: Number(u.elo || 400),
          photoURL: u.photoURL || null,
          skillLabel: u.skillLabel || 'Player',
          bio: u.bio || '',
          country: u.country || '🇮🇳 India',
          avatarEmoji: u.avatarEmoji || '♟️',
        });
      }
    }
  }

  // Merge pending match chats for all mutual friends cleanly in background
  if (currentUid && !currentUid.startsWith('guest_')) {
    for (const fid of allIds) {
      syncMatchChatsIntoFriendThread(currentUid, fid).catch(() => {});
    }
  }

  return [...resultsMap.values()];
}

export function getChatThreadId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('__');
}

export function subscribeChatMessages(
  threadId: string,
  callback: (msgs: ChatMessage[]) => void
): () => void {
  const q = query(
    collection(db, 'chats', threadId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => ({ ...(d.data() as Omit<ChatMessage, 'id'>), id: d.id })));
    },
    () => callback([])
  );
}

export async function sendChatMessage(
  threadId: string,
  message: Omit<ChatMessage, 'id' | 'createdAt'>
) {
  await addDoc(collection(db, 'chats', threadId, 'messages'), {
    ...message,
    createdAt: Date.now(),
  });
}

export interface OnlineMatchPlayer {
  uid: string;
  username: string;
  elo: number;
  avatarEmoji?: string;
}

export interface OnlineChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  text: string;
  createdAt: number;
}

export interface OnlineVoiceSignalEntry {
  id: string;
  fromUid: string;
  signal: unknown;
  at: number;
}

export interface OnlineMatchDoc {
  matchId: string;
  timeControl: string;
  isRated: boolean;
  white: OnlineMatchPlayer;
  black: OnlineMatchPlayer;
  fen: string;
  movesSan: string[];
  lastMove: { from: string; to: string } | null;
  moveCount: number;
  whiteTimeMs: number;
  blackTimeMs: number;
  status: 'active' | 'ended';
  winner: 'w' | 'b' | 'draw' | null;
  reason: string | null;
  whiteLastSeen?: number;
  blackLastSeen?: number;
  voiceRequest?: { fromUid: string; fromName: string; at: number } | null;
  voiceAcceptedBy?: string | null;
  voiceEndedAt?: number | null;
  voiceSignal?: { fromUid: string; signal: unknown; at: number } | null;
  voiceSignals?: OnlineVoiceSignalEntry[];
  chatMessages?: OnlineChatMessage[];
  updatedAt: number;
}

/**
 * Joins a global Firestore matchmaking queue so worldwide players can pair & play
 * live games even without a local companion server running.
 */
export async function joinGlobalFirestoreMatchmaking(
  params: {
    uid: string;
    username: string;
    elo: number;
    avatarEmoji?: string;
    timeControl: string;
    baseMs: number;
    preferredColor: 'random' | 'w' | 'b';
    isRated: boolean;
    eloRange: 'any' | '100' | '250';
  },
  onMatched: (match: OnlineMatchDoc, myColor: 'w' | 'b') => void,
  onError?: (err: string) => void
): Promise<() => void> {
  let stopped = false;
  let unsubQueue: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const cleanup = () => {
    stopped = true;
    if (heartbeat) clearInterval(heartbeat);
    if (unsubQueue) unsubQueue();
    deleteDoc(doc(db, 'global_queue', params.uid)).catch(() => {});
  };

  try {
    const q = query(
      collection(db, 'global_queue'),
      where('status', '==', 'waiting'),
      where('timeControl', '==', params.timeControl),
      limit(15)
    );
    const snap = await getDocs(q);
    const now = Date.now();
    const myLimit = params.eloRange === 'any' ? Infinity : Number(params.eloRange);

    const candidate = snap.docs
      .map((d) => d.data() as any)
      .filter((c) => {
        if (!c || c.uid === params.uid) return false;
        if (now - Number(c.createdAt || 0) > 90000) return false;
        const candLimit = c.eloRange === 'any' || !c.eloRange ? Infinity : Number(c.eloRange);
        const diff = Math.abs(Number(c.elo || 400) - params.elo);
        return diff <= Math.min(myLimit, candLimit);
      })
      .sort((a, b) => Math.abs((a.elo || 400) - params.elo) - Math.abs((b.elo || 400) - params.elo))[0];

    if (candidate && !stopped) {
      const matchId = `gm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const myColor: 'w' | 'b' =
        params.preferredColor === 'w' && candidate.preferredColor !== 'w'
          ? 'w'
          : params.preferredColor === 'b' && candidate.preferredColor !== 'b'
          ? 'b'
          : candidate.preferredColor === 'w'
          ? 'b'
          : candidate.preferredColor === 'b'
          ? 'w'
          : Math.random() < 0.5
          ? 'w'
          : 'b';

      const me: OnlineMatchPlayer = {
        uid: params.uid,
        username: params.username,
        elo: params.elo,
        avatarEmoji: params.avatarEmoji,
      };
      const opp: OnlineMatchPlayer = {
        uid: candidate.uid,
        username: candidate.username || 'Player',
        elo: Number(candidate.elo || 400),
        avatarEmoji: candidate.avatarEmoji,
      };

      const matchDoc: OnlineMatchDoc = {
        matchId,
        timeControl: params.timeControl,
        isRated: params.isRated,
        white: myColor === 'w' ? me : opp,
        black: myColor === 'b' ? me : opp,
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        movesSan: [],
        lastMove: null,
        moveCount: 0,
        whiteTimeMs: params.baseMs,
        blackTimeMs: params.baseMs,
        status: 'active',
        winner: null,
        reason: null,
        whiteLastSeen: Date.now(),
        blackLastSeen: Date.now(),
        updatedAt: Date.now(),
      };

      const claimed = await runTransaction(db, async (tx) => {
        const candRef = doc(db, 'global_queue', candidate.uid);
        const candSnap = await tx.get(candRef);
        if (!candSnap.exists() || candSnap.data()?.status !== 'waiting') {
          return false;
        }
        tx.set(doc(db, 'online_matches', matchId), matchDoc);
        tx.update(candRef, { status: 'matched', matchId });
        tx.delete(doc(db, 'global_queue', params.uid));
        return true;
      });

      if (claimed && !stopped) {
        onMatched(matchDoc, myColor);
        return cleanup;
      }
    }

    if (stopped) return cleanup;

    // Wait in global queue and listen for an opponent claiming us
    await setDoc(doc(db, 'global_queue', params.uid), {
      uid: params.uid,
      username: params.username,
      elo: params.elo,
      avatarEmoji: params.avatarEmoji || '♟️',
      timeControl: params.timeControl,
      preferredColor: params.preferredColor,
      isRated: params.isRated,
      eloRange: params.eloRange,
      status: 'waiting',
      createdAt: Date.now(),
    });

    heartbeat = setInterval(() => {
      if (stopped) return;
      updateDoc(doc(db, 'global_queue', params.uid), { createdAt: Date.now() }).catch(() => {});
    }, 25000);

    unsubQueue = onSnapshot(doc(db, 'global_queue', params.uid), async (snap) => {
      if (stopped || !snap.exists()) return;
      const qData = snap.data();
      if (qData?.status === 'matched' && qData?.matchId) {
        stopped = true;
        if (heartbeat) clearInterval(heartbeat);
        try {
          const mSnap = await getDoc(doc(db, 'online_matches', qData.matchId));
          if (mSnap.exists()) {
            const m = mSnap.data() as OnlineMatchDoc;
            const myColor: 'w' | 'b' = m.white.uid === params.uid ? 'w' : 'b';
            deleteDoc(doc(db, 'global_queue', params.uid)).catch(() => {});
            onMatched(m, myColor);
          }
        } catch {}
      }
    });
  } catch (err: any) {
    if (onError) onError(err?.message || 'Cloud queue unavailable');
  }

  return cleanup;
}

export function subscribeFirestoreOnlineMatch(
  matchId: string,
  onUpdate: (match: OnlineMatchDoc) => void
): () => void {
  return onSnapshot(doc(db, 'online_matches', matchId), (snap) => {
    if (snap.exists()) {
      onUpdate(snap.data() as OnlineMatchDoc);
    }
  });
}

export async function pushFirestoreOnlineMove(
  matchId: string,
  patch: {
    fen: string;
    movesSan: string[];
    lastMove: { from: string; to: string };
    moveCount: number;
    whiteTimeMs: number;
    blackTimeMs: number;
    status?: 'active' | 'ended';
    winner?: 'w' | 'b' | 'draw' | null;
    reason?: string | null;
  }
) {
  await updateDoc(doc(db, 'online_matches', matchId), {
    ...patch,
    updatedAt: Date.now(),
  });
}

export async function resignFirestoreOnlineMatch(matchId: string, resigningColor: 'w' | 'b') {
  const winner = resigningColor === 'w' ? 'b' : 'w';
  await updateDoc(doc(db, 'online_matches', matchId), {
    status: 'ended',
    winner,
    reason: 'Resignation',
    updatedAt: Date.now(),
  });
}

export async function updateFirestoreOnlineVoice(
  matchId: string,
  patch: Partial<
    Pick<OnlineMatchDoc, 'voiceRequest' | 'voiceAcceptedBy' | 'voiceEndedAt' | 'voiceSignal' | 'voiceSignals'>
  >
) {
  await updateDoc(doc(db, 'online_matches', matchId), {
    ...patch,
    updatedAt: Date.now(),
  });
}

export async function pushFirestoreOnlineVoiceSignal(
  matchId: string,
  entry: OnlineVoiceSignalEntry
) {
  await updateDoc(doc(db, 'online_matches', matchId), {
    voiceSignal: { fromUid: entry.fromUid, signal: entry.signal, at: entry.at },
    voiceSignals: arrayUnion(entry),
    updatedAt: Date.now(),
  });
}

export async function sendFirestoreOnlineChat(
  matchId: string,
  msg: OnlineChatMessage
) {
  await updateDoc(doc(db, 'online_matches', matchId), {
    chatMessages: arrayUnion(msg),
    updatedAt: Date.now(),
  });
}

export async function sendFirestoreOnlineHeartbeat(matchId: string, color: 'w' | 'b') {
  const field = color === 'w' ? 'whiteLastSeen' : 'blackLastSeen';
  await updateDoc(doc(db, 'online_matches', matchId), {
    [field]: Date.now(),
  });
}

export async function finishFirestoreOnlineMatch(
  matchId: string,
  winner: 'w' | 'b' | 'draw',
  reason: string
) {
  await updateDoc(doc(db, 'online_matches', matchId), {
    status: 'ended',
    winner,
    reason,
    updatedAt: Date.now(),
  });
}
