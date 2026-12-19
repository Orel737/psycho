"""Render the 24 fps Impala cue sheet to a mono audition file."""
import json
from pathlib import Path
import wave
import numpy as np

root = Path(__file__).resolve().parents[3] / 'assets_data/investigation/expedition/impala-1967/audio'
cues = json.loads((root / 'cues.json').read_text(encoding='utf-8'))
sr = cues['sampleRate']
step = sr // cues['fps']
mix = np.zeros(step*cues['frames'])
for frame, name, *duration in cues['timeline']:
    with wave.open(str(root / cues['sounds'][name]['file']), 'rb') as f:
        x = np.frombuffer(f.readframes(f.getnframes()), dtype='<i2').astype(float)
    start = (frame-1)*step
    if duration:
        x = np.resize(x, step*duration[0])
        ramp = np.linspace(0,1,round(.012*sr))
        x[:len(ramp)] *= ramp
        x[-len(ramp):] *= ramp[::-1]
    mix[start:start+len(x)] += x*.68
assert abs(mix).max() < 32767
with wave.open(str(Path(__file__).with_name("preview.wav")),'wb') as f:
    f.setparams((1,2,sr,0,'NONE',''))
    f.writeframes(np.round(mix).astype('<i2').tobytes())
