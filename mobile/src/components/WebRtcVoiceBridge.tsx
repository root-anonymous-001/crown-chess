import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
const TypedWebView = WebView as unknown as React.ComponentType<any>;

interface WebRtcVoiceBridgeProps {
  active: boolean;
  isInitiator: boolean;
  muted: boolean;
  incomingSignal: { id: string; signal: unknown } | null;
  onOutgoingSignal: (signal: unknown) => void;
  onStatusChange: (status: string) => void;
}

const WEBRTC_HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
<audio id="remoteAudio" autoplay playsinline></audio>
<script>
let pc = null;
let localStream = null;
let started = false;
let remoteDescSet = false;
const pendingCandidates = [];
const earlySignals = [];

function post(type, payload) {
  window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type, payload }));
}

async function createPeer(isInitiator) {
  if (pc) return pc;
  localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  pc = new RTCPeerConnection({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' }
    ]
  });
  localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
  pc.onicecandidate = (e) => {
    if (e.candidate) post('signal', { candidate: e.candidate });
  };
  pc.ontrack = (e) => {
    const audio = document.getElementById('remoteAudio');
    audio.srcObject = e.streams[0];
    audio.play && audio.play().catch(() => {});
    post('status', 'connected');
  };
  pc.onconnectionstatechange = () => {
    if (pc) post('status', pc.connectionState);
  };
  pc.oniceconnectionstatechange = () => {
    if (pc && (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed')) {
      post('status', 'connected');
    }
  };
  if (isInitiator) {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    post('signal', { sdp: pc.localDescription });
  }
  return pc;
}

async function initCall(isInitiator) {
  if (started) return;
  started = true;
  remoteDescSet = false;
  try {
    post('status', 'connecting');
    await createPeer(isInitiator);
    while (earlySignals.length > 0) {
      await handleSignal(earlySignals.shift());
    }
  } catch (err) {
    started = false;
    post('status', 'mic-unavailable');
  }
}

async function handleSignal(sig) {
  if (!sig) return;
  try {
    if (!pc) {
      if (!started) {
        earlySignals.push(sig);
        await initCall(false);
        return;
      }
      earlySignals.push(sig);
      return;
    }
    if (sig.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
      remoteDescSet = true;
      while (pendingCandidates.length > 0) {
        const c = pendingCandidates.shift();
        await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      if (sig.sdp.type === 'offer') {
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        post('signal', { sdp: pc.localDescription });
      }
    } else if (sig.candidate) {
      if (!remoteDescSet) {
        pendingCandidates.push(sig.candidate);
      } else {
        await pc.addIceCandidate(new RTCIceCandidate(sig.candidate));
      }
    }
  } catch (e) {}
}

function setMuted(muted) {
  if (!localStream) return;
  localStream.getAudioTracks().forEach(t => { t.enabled = !muted; });
}

function endCall() {
  started = false;
  remoteDescSet = false;
  pendingCandidates.length = 0;
  earlySignals.length = 0;
  if (localStream) {
    localStream.getTracks().forEach(t => t.stop());
    localStream = null;
  }
  if (pc) {
    pc.close();
    pc = null;
  }
  post('status', 'ended');
}

window.__bridgeCmd = (cmd) => {
  if (cmd.type === 'start') initCall(cmd.isInitiator);
  if (cmd.type === 'signal') handleSignal(cmd.signal);
  if (cmd.type === 'mute') setMuted(cmd.muted);
  if (cmd.type === 'end') endCall();
};
</script>
</body>
</html>`;

export function WebRtcVoiceBridge({
  active,
  isInitiator,
  muted,
  incomingSignal,
  onOutgoingSignal,
  onStatusChange,
}: WebRtcVoiceBridgeProps) {
  const webRef = useRef<any>(null);
  const webLoadedRef = useRef(false);
  const pendingCmdsRef = useRef<unknown[]>([]);
  const processedSignalIdsRef = useRef<Set<string>>(new Set());
  const onOutRef = useRef(onOutgoingSignal);
  const onStatusRef = useRef(onStatusChange);
  onOutRef.current = onOutgoingSignal;
  onStatusRef.current = onStatusChange;

  const sendToWeb = (cmd: unknown) => {
    if (!webLoadedRef.current || !webRef.current) {
      pendingCmdsRef.current.push(cmd);
      return;
    }
    const js = `window.__bridgeCmd && window.__bridgeCmd(${JSON.stringify(cmd)}); true;`;
    webRef.current.injectJavaScript(js);
  };

  useEffect(() => {
    if (!active) {
      webLoadedRef.current = false;
      pendingCmdsRef.current = [];
      processedSignalIdsRef.current.clear();
      return;
    }
    sendToWeb({ type: 'start', isInitiator });
  }, [active, isInitiator]);

  useEffect(() => {
    if (active) {
      sendToWeb({ type: 'mute', muted });
    }
  }, [muted, active]);

  useEffect(() => {
    if (!active || !incomingSignal) return;
    if (processedSignalIdsRef.current.has(incomingSignal.id)) return;
    processedSignalIdsRef.current.add(incomingSignal.id);
    sendToWeb({ type: 'signal', signal: incomingSignal.signal });
  }, [incomingSignal, active]);

  if (!active) return null;

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'signal') onOutRef.current(msg.payload);
      if (msg.type === 'status') onStatusRef.current(String(msg.payload));
    } catch {}
  };

  return (
    <View style={{ width: 0, height: 0, overflow: 'hidden' }}>
      <TypedWebView
        ref={webRef}
        source={{ html: WEBRTC_HTML, baseUrl: 'https://localhost' }}
        originWhitelist={['*']}
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant"
        allowsInlineMediaPlayback
        onLoadEnd={() => {
          webLoadedRef.current = true;
          while (pendingCmdsRef.current.length > 0) {
            const cmd = pendingCmdsRef.current.shift();
            if (cmd) sendToWeb(cmd);
          }
        }}
        onMessage={handleMessage}
        javaScriptEnabled
      />
    </View>
  );
}
