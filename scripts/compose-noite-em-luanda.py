#!/usr/bin/env python3
"""
DARK BOT — DarkMusic Studio Composer (Local Studio Render)
Composes, renders (GeneralUser-GS SF2 via TinySoundFont), and masters (-14 LUFS via ffmpeg)
an original Afro-Pop / Kizomba / Synth-Pop instrumental: "Noite em Luanda" (104 BPM, F# minor).
"""
import json
import os
import random
import subprocess
import sys

import imageio_ffmpeg
import mido
import numpy as np
import soundfile as sf
import tinysoundfont as tsf

OUT_DIR = "/home/user/dark-bot/exports"
SF2_PATH = "/tmp/GeneralUser-GS.sf2"
os.makedirs(OUT_DIR, exist_ok=True)

BPM = 104
TICKS_PER_BEAT = 480
BAR = TICKS_PER_BEAT * 4  # 4/4
SR = 44100
rng = random.Random(2026)

# Chord progression: F#m9 - Dmaj9 - Aadd9 - E6/9 (lush modern Afro-Pop / Kizomba!)
# Roots (MIDI octave 2 for bass, voiced chords octave 3-4)
CHORDS_VERSE = [
    ("F#m9", 42, [54, 57, 61, 64, 68]),  # F#3 A3 C#4 E4 G#4
    ("Dmaj9", 38, [50, 54, 57, 61, 64]), # D3 F#3 A3 C#4 E4
    ("Aadd9", 45, [52, 57, 61, 64, 71]), # E3 A3 C#4 E4 B4
    ("E6",    40, [52, 56, 59, 61, 64]), # E3 G#3 B3 C#4 E4
]
# Pre-Chorus lift: Bm7 - C#m7 - Dmaj9 - E7sus4
CHORDS_PRE = [
    ("Bm7",    35, [50, 54, 57, 59, 62]),
    ("C#m7",   37, [52, 56, 59, 61, 64]),
    ("Dmaj9",  38, [50, 54, 57, 61, 64]),
    ("E7sus4", 40, [52, 57, 59, 62, 68]),
]
# Chorus (anthem lift): Dmaj9 - E6 - F#m9 - Aadd9
CHORDS_CHORUS = [
    ("Dmaj9", 38, [50, 54, 57, 61, 64]),
    ("E6",    40, [52, 56, 59, 61, 64]),
    ("F#m9",  42, [54, 57, 61, 64, 68]),
    ("Aadd9", 45, [52, 57, 61, 64, 71]),
]

# Song structure (44 bars @ 104 BPM ≈ 101.5s + reverb tail ≈ 1:45)
SECTIONS = [
    ("intro",    0,  4, CHORDS_VERSE),
    ("verse1",   4,  8, CHORDS_VERSE),
    ("pre",     12,  4, CHORDS_PRE),
    ("chorus1", 16,  8, CHORDS_CHORUS),
    ("bridge",  24,  8, CHORDS_VERSE),
    ("chorus2", 32,  8, CHORDS_CHORUS),
    ("outro",   40,  4, CHORDS_VERSE),
]
TOTAL_BARS = 44

# Channels & GM Instruments
CH_RHODES  = 0  # 4  Tine Electric Piano
CH_GUITAR  = 1  # 24 Nylon Guitar
CH_BASS    = 2  # 33 Finger Bass
CH_PAD     = 3  # 89 Warm Pad
CH_STRINGS = 4  # 49 Slow Strings
CH_LEAD    = 5  # 88 Fantasia / melodic hook
CH_FLUTE   = 6  # 73 Flute counter-melody
CH_SYNTHB  = 7  # 38 Synth Bass (chorus sub layer)
CH_BRASS   = 8  # 61 Brass Section (chorus accents)
CH_DRUMS   = 9  # Bank 128 Standard Drum Kit

def human(v, amt=5):
    return max(1, min(127, int(v + rng.randint(-amt, amt))))

def tick_jit(t, amt=10):
    return max(0, int(t + rng.randint(-amt, amt)))

class NoteList:
    def __init__(self):
        self.events = []  # (tick, type, ch, a, b)

    def note(self, ch, pitch, start_tick, dur_tick, vel, jitter=True):
        s = tick_jit(start_tick, 8) if jitter else int(start_tick)
        d = max(40, int(dur_tick))
        v = human(vel, 4) if jitter else max(1, min(127, int(vel)))
        self.events.append((s, "on", ch, pitch, v))
        self.events.append((s + d, "off", ch, pitch, 0))

    def program(self, ch, bank, preset):
        self.events.append((0, "prog", ch, bank, preset))

    def cc(self, ch, num, val, tick=0):
        self.events.append((int(tick), "cc", ch, num, max(0, min(127, int(val)))))

nl = NoteList()

# Program setup & stereo mix balance
INSTRUMENTS = [
    (CH_RHODES,  0, 4,  92, 54, 58, 35),   # vol, pan, reverb, chorus
    (CH_GUITAR,  0, 24, 82, 82, 46, 20),
    (CH_BASS,    0, 33, 108, 64, 12, 8),
    (CH_PAD,     0, 89, 64, 64, 78, 52),
    (CH_STRINGS, 0, 49, 68, 50, 72, 34),
    (CH_LEAD,    0, 88, 92, 68, 64, 42),
    (CH_FLUTE,   0, 73, 74, 44, 68, 22),
    (CH_SYNTHB,  0, 38, 72, 64, 10, 12),
    (CH_BRASS,   0, 61, 68, 76, 48, 18),
]
for ch, bank, preset, vol, pan, rev, cho in INSTRUMENTS:
    nl.program(ch, bank, preset)
    nl.cc(ch, 7, vol)    # Volume
    nl.cc(ch, 10, pan)   # Stereo pan
    nl.cc(ch, 91, rev)   # Reverb send
    nl.cc(ch, 93, cho)   # Chorus send
nl.program(CH_DRUMS, 0, 0)
nl.cc(CH_DRUMS, 7, 106)
nl.cc(CH_DRUMS, 91, 26)

# Drum MIDI pitches (GM)
KICK = 36
RIM = 37
SNARE = 38
CLAP = 39
HAT_C = 42
HAT_O = 46
TOM_L = 45
TOM_M = 47
CRASH = 49
RIDE = 51
TAMB = 54
CONGA_H = 62
CONGA_M = 63
CONGA_L = 64
SHAKER = 70

def add_kizomba_drums(bar_idx, section, bar_in_sec):
    t0 = bar_idx * BAR
    beat = TICKS_PER_BEAT
    sixteenth = beat // 4

    # Crash on chorus entries & bridge drop
    if bar_in_sec == 0 and section in ("chorus1", "chorus2"):
        nl.note(CH_DRUMS, CRASH, t0, beat * 2, 92, jitter=False)

    if section == "intro":
        # Soft shaker + occasional rim
        for s in range(0, 16, 2):
            vel = 36 + (bar_in_sec * 6) + (10 if s % 4 == 0 else 0)
            nl.note(CH_DRUMS, SHAKER, t0 + s * sixteenth, 90, vel)
        if bar_in_sec >= 2:
            nl.note(CH_DRUMS, KICK, t0, beat // 2, 68)
            nl.note(CH_DRUMS, KICK, t0 + int(beat * 2.5), beat // 2, 60)
        return

    if section == "outro":
        fade = max(0.35, 1.0 - bar_in_sec * 0.22)
        for s in range(0, 16, 2):
            nl.note(CH_DRUMS, SHAKER, t0 + s * sixteenth, 90, int(42 * fade))
        if bar_in_sec < 2:
            nl.note(CH_DRUMS, KICK, t0, beat // 2, int(74 * fade))
            nl.note(CH_DRUMS, RIM, t0 + int(beat * 1.5), beat // 3, int(52 * fade))
        return

    # Kizomba/Afro-pop kick pattern (signature syncopation: 1, 2&, 3, 4& subtly)
    kick_vel = 104 if section.startswith("chorus") else (84 if section == "bridge" else 94)
    nl.note(CH_DRUMS, KICK, t0, beat // 2, kick_vel, jitter=False)
    nl.note(CH_DRUMS, KICK, t0 + int(beat * 1.5), beat // 2, int(kick_vel * 0.78))
    nl.note(CH_DRUMS, KICK, t0 + beat * 2, beat // 2, int(kick_vel * 0.94), jitter=False)
    if bar_in_sec % 2 == 1 and section != "bridge":
        nl.note(CH_DRUMS, KICK, t0 + int(beat * 3.5), beat // 2, int(kick_vel * 0.72))

    # Rimshot / clap Afro-kizomba pocket
    if section == "verse1":
        nl.note(CH_DRUMS, RIM, t0 + beat, 120, 74)
        nl.note(CH_DRUMS, RIM, t0 + int(beat * 2.75), 120, 62)
        nl.note(CH_DRUMS, RIM, t0 + beat * 3, 120, 78)
    elif section == "pre":
        nl.note(CH_DRUMS, RIM, t0 + beat, 120, 78)
        nl.note(CH_DRUMS, CLAP, t0 + beat * 3, 150, 72)
        if bar_in_sec == 3:
            # Snare fill into chorus
            for i in range(4):
                nl.note(CH_DRUMS, SNARE, t0 + beat * 2 + i * (beat // 2), 120, 68 + i * 12)
    elif section.startswith("chorus"):
        nl.note(CH_DRUMS, CLAP, t0 + beat, 160, 88)
        nl.note(CH_DRUMS, SNARE, t0 + beat, 140, 68)
        nl.note(CH_DRUMS, CLAP, t0 + beat * 3, 160, 92)
        nl.note(CH_DRUMS, SNARE, t0 + beat * 3, 140, 72)
        nl.note(CH_DRUMS, RIM, t0 + int(beat * 2.75), 100, 60)
        if bar_in_sec == 7:
            # Turnaround tom fill
            nl.note(CH_DRUMS, SNARE, t0 + beat * 3, 110, 96)
            nl.note(CH_DRUMS, TOM_M, t0 + int(beat * 3.25), 110, 84)
            nl.note(CH_DRUMS, TOM_L, t0 + int(beat * 3.5), 110, 92)
            nl.note(CH_DRUMS, SNARE, t0 + int(beat * 3.75), 110, 100)
    elif section == "bridge":
        nl.note(CH_DRUMS, RIM, t0 + beat, 120, 58)
        nl.note(CH_DRUMS, RIM, t0 + beat * 3, 120, 60)
        if bar_in_sec == 7:
            for i in range(8):
                nl.note(CH_DRUMS, SNARE, t0 + beat * 2 + i * sixteenth * 2, 100, 55 + i * 8)

    # Shakers & hi-hats (warm human groove)
    for s in range(16):
        if section == "bridge" and s % 2 == 1:
            continue
        is_off = (s % 4 == 2)
        base_sh = 62 if section.startswith("chorus") else 46
        if s % 2 == 0 or section.startswith("chorus"):
            nl.note(CH_DRUMS, SHAKER, t0 + s * sixteenth, 80, base_sh + (14 if is_off else -6))
        if section in ("verse1", "pre", "chorus1", "chorus2"):
            if s % 2 == 0:
                nl.note(CH_DRUMS, HAT_C, t0 + s * sixteenth, 75, 48 + (16 if is_off else 0))
            if section.startswith("chorus") and s == 14:
                nl.note(CH_DRUMS, HAT_O, t0 + s * sixteenth, 220, 68)
        if section == "chorus2" and s % 4 == 2:
            nl.note(CH_DRUMS, TAMB, t0 + s * sixteenth, 110, 58)

    # Conga groove (classic Angolan / Afro-Pop pulse!)
    if section in ("verse1", "chorus1", "chorus2"):
        conga_vel = 68 if section.startswith("chorus") else 54
        nl.note(CH_DRUMS, CONGA_H, t0 + int(beat * 0.75), 110, conga_vel)
        nl.note(CH_DRUMS, CONGA_M, t0 + int(beat * 1.5),  120, conga_vel + 6)
        nl.note(CH_DRUMS, CONGA_L, t0 + int(beat * 2.5),  140, conga_vel + 8)
        nl.note(CH_DRUMS, CONGA_H, t0 + int(beat * 3.25), 110, conga_vel)
        nl.note(CH_DRUMS, CONGA_M, t0 + int(beat * 3.75), 110, conga_vel - 4)

def add_chord_layers(bar_idx, section, bar_in_sec, chord_info):
    _, root, voicing = chord_info
    t0 = bar_idx * BAR
    beat = TICKS_PER_BEAT

    # Rhodes electric piano (comping with rhythmic syncopation)
    if section in ("intro", "outro"):
        fade = 1.0 if section == "intro" else max(0.35, 1.0 - bar_in_sec * 0.22)
        for p in voicing:
            nl.note(CH_RHODES, p, t0, BAR - 60, int(68 * fade))
    elif section == "bridge":
        for i, p in enumerate(voicing):
            nl.note(CH_RHODES, p, t0 + i * 28, beat * 2 - 40, 62)
            nl.note(CH_RHODES, p, t0 + beat * 2 + i * 20, beat * 2 - 40, 54)
    elif section.startswith("chorus"):
        hits = [(0, beat * 1.5, 76), (beat * 1.5, beat * 1.0, 62), (beat * 2.5, beat * 1.5, 72)]
        for offset, dur, vel in hits:
            for p in voicing:
                nl.note(CH_RHODES, p, t0 + offset, dur - 35, vel)
    else:  # verse / pre
        hits = [(0, beat * 1.75, 68), (beat * 2.25, beat * 1.5, 58)]
        for offset, dur, vel in hits:
            for p in voicing:
                nl.note(CH_RHODES, p, t0 + offset, dur - 35, vel)

    # Warm Pad + Slow Strings
    if section in ("intro", "pre", "chorus1", "chorus2", "bridge", "outro"):
        pad_vel = 48 if section in ("intro", "outro", "bridge") else 58
        if section == "outro":
            pad_vel = int(pad_vel * max(0.35, 1.0 - bar_in_sec * 0.22))
        for p in voicing[:4]:
            nl.note(CH_PAD, p + 12 if p < 55 else p, t0, BAR - 30, pad_vel, jitter=False)
    if section in ("pre", "chorus1", "chorus2", "bridge"):
        str_vel = 58 if section.startswith("chorus") else 44
        for p in (voicing[0] + 12, voicing[2] + 12, voicing[3] + 12):
            nl.note(CH_STRINGS, p, t0, BAR - 40, str_vel, jitter=False)

    # Acoustic Nylon Guitar Afro-Pop arpeggio (authentic sparkle!)
    if section in ("verse1", "chorus1", "chorus2", "bridge"):
        arp = [voicing[0] + 12, voicing[2] + 12, voicing[1] + 12, voicing[3] + 12,
               voicing[2] + 12, voicing[4],      voicing[1] + 12, voicing[3] + 12]
        g_vel = 66 if section.startswith("chorus") else 56
        for i, p in enumerate(arp):
            # Syncopated eighth-note groove
            pos = t0 + i * (beat // 2) + (18 if i % 2 == 1 else 0)
            nl.note(CH_GUITAR, p, pos, beat // 2 + 120, g_vel - (8 if i % 2 == 1 else 0))

    # Bass (deep melodic pocket!)
    if section != "intro":
        b_fade = max(0.4, 1.0 - bar_in_sec * 0.22) if section == "outro" else 1.0
        b_vel = int((102 if section.startswith("chorus") else 90) * b_fade)
        fifth = root + 7
        oct_hi = root + 12
        pattern = [
            (0, beat * 0.9, root, b_vel),
            (beat * 1.5, beat * 0.45, root, int(b_vel * 0.82)),
            (beat * 2.0, beat * 0.9, fifth if bar_in_sec % 2 == 1 else root, int(b_vel * 0.92)),
            (beat * 3.0, beat * 0.45, oct_hi, int(b_vel * 0.78)),
            (beat * 3.5, beat * 0.45, root + 2 if bar_in_sec == 3 else fifth, int(b_vel * 0.8)),
        ]
        if section == "outro" and bar_in_sec >= 2:
            pattern = [(0, BAR - 100, root, b_vel)]
        for off, dur, p, v in pattern:
            nl.note(CH_BASS, p, t0 + off, dur, v)
            if section.startswith("chorus"):
                nl.note(CH_SYNTHB, p, t0 + off, dur, int(v * 0.65))

    # Brass stabs in chorus for unmistakable Afro-pop punch!
    if section.startswith("chorus") and bar_in_sec % 2 == 0:
        for p in (voicing[1] + 12, voicing[2] + 12, voicing[3] + 12):
            nl.note(CH_BRASS, p, t0, beat * 0.4, 72)
            nl.note(CH_BRASS, p, t0 + int(beat * 2.5), beat * 0.35, 62)

# Catchy original melodies in F# minor / A major:
# F#4=66, G#4=68, A4=69, B4=71, C#5=73, D5=74, E5=76, F#5=78, G#5=80, A5=81
VERSE_MELODY_4 = [
    [(0.0, 0.75, 73), (1.0, 0.5, 71), (1.5, 1.0, 69), (3.0, 0.75, 68)],   # F#m9
    [(0.0, 0.75, 69), (1.0, 0.5, 66), (1.5, 1.5, 69), (3.25, 0.5, 71)],   # Dmaj9
    [(0.0, 1.0, 73),  (1.5, 0.5, 76), (2.0, 1.25, 73), (3.5, 0.5, 71)],   # Aadd9
    [(0.0, 0.75, 68), (1.0, 0.75, 71), (2.0, 1.75, 68)],                  # E6
]
CHORUS_HOOK_4 = [
    [(0.0, 0.5, 78), (0.5, 0.5, 76), (1.0, 1.0, 73), (2.25, 0.5, 74), (2.75, 0.5, 76), (3.25, 0.75, 78)], # Dmaj9
    [(0.0, 0.75, 80), (1.0, 0.5, 78), (1.5, 1.0, 76), (2.75, 0.5, 73), (3.25, 0.75, 76)],                 # E6
    [(0.0, 0.5, 81), (0.5, 0.5, 78), (1.0, 0.75, 76), (2.0, 0.75, 73), (3.0, 0.5, 71), (3.5, 0.5, 73)],   # F#m9
    [(0.0, 1.0, 76), (1.25, 0.5, 73), (1.75, 0.5, 71), (2.25, 1.5, 73)],                                   # Aadd9
]
BRIDGE_MELODY_4 = [
    [(0.0, 1.5, 73), (1.75, 0.75, 71), (2.5, 1.25, 69)],
    [(0.0, 1.5, 66), (1.75, 0.75, 69), (2.5, 1.25, 73)],
    [(0.0, 1.25, 76), (1.5, 0.75, 73), (2.5, 1.25, 71)],
    [(0.0, 2.0, 68), (2.25, 1.5, 71)],
]

def add_melodies(bar_idx, section, bar_in_sec):
    t0 = bar_idx * BAR
    beat = TICKS_PER_BEAT
    if section == "verse1":
        phrase = VERSE_MELODY_4[bar_in_sec % 4]
        for start_b, dur_b, pitch in phrase:
            nl.note(CH_FLUTE, pitch, t0 + start_b * beat, dur_b * beat * 0.92, 74)
    elif section.startswith("chorus"):
        phrase = CHORUS_HOOK_4[bar_in_sec % 4]
        for start_b, dur_b, pitch in phrase:
            vel = 96 if section == "chorus2" else 88
            nl.note(CH_LEAD, pitch, t0 + start_b * beat, dur_b * beat * 0.92, vel)
            if section == "chorus2":
                # Octave shimmer + warm flute harmony in final chorus
                nl.note(CH_FLUTE, pitch - 12, t0 + start_b * beat, dur_b * beat * 0.88, 66)
    elif section == "bridge":
        phrase = BRIDGE_MELODY_4[bar_in_sec % 4]
        for start_b, dur_b, pitch in phrase:
            nl.note(CH_FLUTE, pitch, t0 + start_b * beat, dur_b * beat * 0.95, 70)
    elif section == "pre":
        # Ascending anticipation motif
        notes = [69 + bar_in_sec * 2, 71 + bar_in_sec * 2, 73 + bar_in_sec * 2, 76 + min(bar_in_sec, 2) * 2]
        for i, p in enumerate(notes):
            nl.note(CH_LEAD, p, t0 + i * beat, beat * 0.72, 62 + bar_in_sec * 8)

# Build the entire 44-bar arrangement!
for sec_name, start_bar, length, chords in SECTIONS:
    for i in range(length):
        b = start_bar + i
        add_kizomba_drums(b, sec_name, i)
        add_chord_layers(b, sec_name, i, chords[i % len(chords)])
        add_melodies(b, sec_name, i)

# Export editable MIDI file (.mid)
mid = mido.MidiFile(ticks_per_beat=TICKS_PER_BEAT)
meta_track = mido.MidiTrack()
meta_track.append(mido.MetaMessage("track_name", name="Noite em Luanda - DARK BOT Studio", time=0))
meta_track.append(mido.MetaMessage("set_tempo", tempo=mido.bpm2tempo(BPM), time=0))
meta_track.append(mido.MetaMessage("time_signature", numerator=4, denominator=4, time=0))
mid.tracks.append(meta_track)

music_track = mido.MidiTrack()
mid.tracks.append(music_track)
nl.events.sort(key=lambda e: (e[0], 0 if e[1] in ("prog", "cc") else (1 if e[1] == "off" else 2)))

last_t = 0
for tick, etype, ch, a, b in nl.events:
    delta = max(0, tick - last_t)
    last_t = tick
    if etype == "prog":
        music_track.append(mido.Message("control_change", channel=ch, control=0, value=a, time=delta))
        music_track.append(mido.Message("program_change", channel=ch, program=b, time=0))
    elif etype == "cc":
        music_track.append(mido.Message("control_change", channel=ch, control=a, value=b, time=delta))
    elif etype == "on":
        music_track.append(mido.Message("note_on", channel=ch, note=a, velocity=b, time=delta))
    elif etype == "off":
        music_track.append(mido.Message("note_off", channel=ch, note=a, velocity=0, time=delta))

mid_path = os.path.join(OUT_DIR, "noite-em-luanda.mid")
mid.save(mid_path)
print("Saved MIDI:", mid_path, f"({os.path.getsize(mid_path)} bytes)")

# Render MIDI → stereo 44.1 kHz WAV via TinySoundFont + GeneralUser-GS.sf2
synth = tsf.Synth(samplerate=SR, gain=-1.5)
sfid = synth.sfload(SF2_PATH)
seq = tsf.Sequencer(synth)
seq.midi_load(mid_path)

total_sec = (TOTAL_BARS * 4) * (60.0 / BPM) + 3.2  # reverb tail
total_frames = int(total_sec * SR)
block = 4096
audio = np.zeros((total_frames, 2), dtype=np.float32)

pos = 0
while pos < total_frames:
    n = min(block, total_frames - pos)
    buf = synth.generate(n)  # returns interleaved float32 array via ctypes/bytes
    arr = np.frombuffer(buf, dtype=np.float32).reshape(-1, 2)
    audio[pos:pos + len(arr)] = arr[:n]
    pos += n

# Peak safety before mastering
peak = float(np.max(np.abs(audio)))
if peak > 0:
    audio = audio * (0.92 / peak)

raw_wav = "/tmp/noite-em-luanda-raw.wav"
sf.write(raw_wav, audio, SR, subtype="PCM_24")
print(f"Rendered raw WAV: {total_sec:.1f}s, peak={peak:.3f}")

# Studio Mastering Chain with FFmpeg (-14 LUFS Spotify/YouTube target + bright air EQ + wide stereo + smooth fade)
ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
master_mp3 = os.path.join(OUT_DIR, "noite-em-luanda-master.mp3")
af = ",".join([
    "highpass=f=32",
    "aecho=0.8:0.86:42|68:0.16|0.10",
    "equalizer=f=160:t=q:w=1.1:g=-2.8",
    "equalizer=f=380:t=q:w=1.4:g=-1.5",
    "equalizer=f=2800:t=q:w=1.0:g=2.8",
    "equalizer=f=6500:t=q:w=0.9:g=3.4",
    "equalizer=f=12000:t=q:w=0.8:g=3.8",
    "extrastereo=m=1.45",
    f"afade=t=in:st=0:d=0.6",
    f"afade=t=out:st={total_sec - 3.6:.2f}:d=3.4",
    "loudnorm=I=-14:TP=-1.0:LRA=11",
])
cmd = [
    ffmpeg, "-y", "-hide_banner", "-i", raw_wav,
    "-af", af,
    "-ar", "44100", "-ac", "2", "-b:a", "320k",
    "-metadata", "title=Noite em Luanda (Instrumental Master)",
    "-metadata", "artist=DARK BOT · DarkMusic Studio",
    "-metadata", "album=DarkMusic Studio Demo 2026",
    "-metadata", "genre=Afro-Pop / Kizomba / Synth-Pop",
    "-metadata", "comment=Composed algorithmically & rendered with GeneralUser-GS SF2 + FFmpeg -14 LUFS master",
    master_mp3,
]
res = subprocess.run(cmd, capture_output=True, text=True)
if res.returncode != 0:
    print("FFMPEG ERROR:", res.stderr[-800:])
    sys.exit(1)

# Measure final loudness!
meas = subprocess.run(
    [ffmpeg, "-hide_banner", "-i", master_mp3, "-af", "ebur128=peak=true", "-f", "null", "-"],
    capture_output=True, text=True
)
summary = [l for l in meas.stderr.splitlines() if "I:" in l or "Peak:" in l or "LRA:" in l][-4:]
print("Master MP3:", master_mp3, f"({os.path.getsize(master_mp3)/1024:.0f} KB)")
print("Loudness report:", " | ".join(s.strip() for s in summary))

# Save companion studio composition plan (ready for YuE2 / ACE-Step 1.5 / Lyria 3.5 / ElevenLabs!)
plan = {
    "title": "Noite em Luanda",
    "genre": "Afro-Pop / Kizomba / Synth-Pop",
    "bpm": BPM,
    "key": "F# minor / A major",
    "duration_seconds": round(total_sec, 1),
    "structure": [{"section": n, "start_bar": s + 1, "bars": l} for n, s, l, _ in SECTIONS],
    "chords": {
        "verse_bridge_intro": [c[0] for c in CHORDS_VERSE],
        "pre_chorus": [c[0] for c in CHORDS_PRE],
        "chorus": [c[0] for c in CHORDS_CHORUS],
    },
    "prompt_for_neural_engines": (
        "Modern Angolan afro-pop meets silky kizomba and dreamy synth-pop, 104 BPM, F# minor, "
        "warm soulful vocal, Rhodes electric piano chords, nylon acoustic guitar arpeggio, deep finger bass, "
        "syncopated congas and rimshot groove, punchy brass hook accents, wide lush strings, radio-ready -14 LUFS master"
    ),
    "lyrics_pt": """[Intro]
(Suave, brisa da Ilha de Luanda, Rhodes e violão)

[Verse 1]
Luzes de néon refletem na baía
O vento morno traz a nossa melodia
Esquece o peso que ficou lá trás
O som do baixo diz que hoje é só paz

[Pre-Chorus]
O céu se abre e o ritmo nos chama
Cada batida acende a nossa chama

[Chorus]
Oh, na noite em Luanda a gente brilha mais
Dançando livre sem olhar pra trás
O coração no tempo desse som
Meu mundo inteiro gira no teu tom

[Bridge]
Se a chuva cair, fica perto de mim
Nessa kizomba que não tem mais fim

[Chorus]
Oh, na noite em Luanda a gente brilha mais
Dançando livre sem olhar pra trás
O coração no tempo desse som
Meu mundo inteiro gira no teu tom

[Outro]
Noite em Luanda... até o sol nascer.""",
    "files": {
        "master_mp3": "exports/noite-em-luanda-master.mp3",
        "editable_midi": "exports/noite-em-luanda.mid",
    },
    "honesty_note": (
        "Instrumental renderizado localmente no sandbox com GeneralUser-GS.sf2 + TinySoundFont + "
        "masterização FFmpeg (-14 LUFS), porque os Spaces gratuitos ZeroGPU exigem HF_TOKEN "
        "e as APIs vocais (Lyria 3.5, ElevenLabs, fal.ai) exigem chaves de API. "
        "Usa o prompt e a letra acima directamente em !criar quando configurares HF_TOKEN ou FAL_KEY."
    ),
}
plan_path = os.path.join(OUT_DIR, "noite-em-luanda-plan.json")
with open(plan_path, "w", encoding="utf-8") as f:
    json.dump(plan, f, ensure_ascii=False, indent=2)
print("Saved composition plan:", plan_path)
