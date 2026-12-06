import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
const TypedWebView = WebView as unknown as React.ComponentType<any>;

interface WebRtcVoiceBridgeProps {
  active: boolean;
  isInitiator: boolean;
  muted: boolean;
  incomingSignal: unknown | null;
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

function post(type, payload) {
  window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type, payload }));
}

async function initCall(isInitiator) {
  if (started) return;
  started = true;
  try {
    post('status', 'connecting');
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });
    localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
    pc.onicecandidate = (e) => {
      if (e.candidate) post('signal', { candidate: e.candidate });
    };
    pc.ontrack = (e) => {
      const audio = document.getElementById('remoteAudio');
      audio.srcObject = e.streams[0];
      post('status', 'connected');
    };
    pc.onconnectionstatechange = () => {
      if (pc) post('status', pc.connectionState);
    };
    if (isInitiator) {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      post('signal', { sdp: pc.localDescription });
    }
  } catch (err) {
    post('status', 'mic-unavailable');
  }
}

async function handleSignal(sig) {
  try {
    if (!pc) await initCall(false);
    if (!pc) return;
    if (sig.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
      if (sig.sdp.type === 'offer') {
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        post('signal', { sdp: pc.localDescription });
      }
    } else if (sig.candidate) {
      await pc.addIceCandidate(new RTCIceCandidate(sig.candidate));
    }
  } catch (e) {}
}

function setMuted(muted) {
  if (!localStream) return;
  localStream.getAudioTracks().forEach(t => { t.enabled = !muted; });
}

function endCall() {
  started = false;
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

  const sendToWeb = (cmd: unknown) => {
    const js = `window.__bridgeCmd && window.__bridgeCmd(${JSON.stringify(cmd)}); true;`;
    webRef.current?.injectJavaScript(js);
  };

  useEffect(() => {
    if (active) {
      sendToWeb({ type: 'start', isInitiator });
    } else {
      sendToWeb({ type: 'end' });
    }
  }, [active, isInitiator]);

  useEffect(() => {
    if (active) {
      sendToWeb({ type: 'mute', muted });
    }
  }, [muted, active]);

  useEffect(() => {
    if (active && incomingSignal) {
      sendToWeb({ type: 'signal', signal: incomingSignal });
    }
  }, [incomingSignal, active]);

  if (!active) return null;

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'signal') onOutgoingSignal(msg.payload);
      if (msg.type === 'status') onStatusChange(String(msg.payload));
    } catch {}
  };

  return (
    <View style={{ width: 0, height: 0, overflow: 'hidden' }}>
      <TypedWebView
        ref={webRef}
        source={{ html: WEBRTC_HTML, baseUrl: 'https://localhost' }}
        originWhitelist={['*']}
        mediaPlaybackRequiresUserAction={false}
        allowsInlineMediaPlayback
        onMessage={handleMessage}
        javaScriptEnabled
      />
    </View>
  );
}
