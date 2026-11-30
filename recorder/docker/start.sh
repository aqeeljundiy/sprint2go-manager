#!/bin/sh
# Virtual screen + audio device for the bots, then the recorder.
set -e
rm -f /tmp/.X99-lock
Xvfb :99 -screen 0 1280x720x24 -nolisten tcp &

# PulseAudio as root in a container: give it a runtime dir, a clean 48kHz playback sink,
# and a SEPARATE silent mic sink so meeting audio never loops back into the virtual microphone.
export XDG_RUNTIME_DIR=/tmp/runtime-root
mkdir -p "$XDG_RUNTIME_DIR" && chmod 700 "$XDG_RUNTIME_DIR"
pulseaudio -D --exit-idle-time=-1 --disallow-exit --high-priority=no --realtime-scheduling=no \
  --log-target=stderr \
  --load="module-null-sink sink_name=bot rate=48000 channels=2 sink_properties=device.description=Bot" \
  --load="module-null-sink sink_name=mic_silence rate=48000 channels=1 sink_properties=device.description=MicSilence" \
  --load="module-virtual-source source_name=botmic master=mic_silence.monitor" 2>/tmp/pulse.log || true
sleep 1
if pactl info >/dev/null 2>&1; then
  pactl set-default-sink bot 2>/dev/null || true
  pactl set-default-source botmic 2>/dev/null || true
  echo "audio: pulseaudio ok ($(pactl list short sinks | wc -l) sinks, $(pactl list short sources | wc -l) sources)"
else
  echo "audio: pulseaudio NOT running"; tail -5 /tmp/pulse.log
fi
exec node server.mjs
