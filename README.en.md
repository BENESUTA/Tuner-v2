# Harmonic Beat Frequency Meter

[日本語](README.md) | English

**Live page: <https://benesuta.github.io/Tuner-v2/>**
(This repository is built and published with GitHub Pages. Open it in a browser and it is ready to use.)

**How it works: <https://benesuta.github.io/Tuner-v2/how.html>** (complex beats and the math, with equations and live demos)

A browser tool that measures the fundamental frequency with high resolution, even when the source is mixed with noise or other sounds.
The meter is a single HTML file (`index.html`) and needs no server-side processing or external libraries. The explanation page (`how.html`) is a single file too.

The idea of measuring frequency from beats comes from [BENESUTA/High-resolution-tuner](https://github.com/BENESUTA/High-resolution-tuner).
That tool places a reference sine next to the fundamental and counts the beats. This tool extends the same principle to **every harmonic** and reads the beats of all harmonics together.

## Features

- **Robust to noise**: the beat of each harmonic is taken only from the band around it (±20 Hz by default) and read from how its phase turns, so the precision is close to the theoretical limit (the Cramér–Rao bound).
- **Works with other sounds mixed in**: harmonics that overlap another sound are rejected automatically as outliers.
- **Works with a weak or completely missing fundamental**: the fundamental is derived from the 2nd and higher harmonics.
- **Handles string inharmonicity**: for sounds such as piano or guitar, whose upper harmonics run progressively sharp, the stretch coefficient B is estimated at the same time.
- **Keeps up when the pitch moves**: when the pitch is found to have moved, the window restarts from that point, so even a long window catches up with a new pitch in about 0.2 s. While the pitch is moving the display says "Measuring…", and the error (1σ) is widened by the lag.
- **Measures the centre of a vibrato**: a periodic swing is fitted and taken out, and the centre of the swing is reported. When the swing reaches the edge of the band, the band widens automatically.
- **Shows its error**: the 1σ of the reading is computed from the noise of each harmonic and displayed with the value. The accuracy test checks that the 1σ shown matches the actual error.
- **Shows a classic method for comparison**: a method that measures from the zero crossings of a single beat at the fundamental (an independent re-implementation) is displayed alongside.

## Usage

1. Open the live page <https://benesuta.github.io/Tuner-v2/>. Opening a local copy of `index.html` in a browser also works.
2. Choose the input in the top bar and press **Start**.
   - **Test signal** (detailed view only): builds a synthetic tone with adjustable frequency, number of harmonics, noise level (SNR), interfering sounds, string inharmonicity and more, and shows the error against the true value. In the detailed view it starts automatically when the page opens.
   - **Microphone**: captured with echo cancellation, noise suppression and auto gain turned off. Browser permission is required.
     - **Microphone choice**: pick a device from the list. Names appear once access is allowed. Switching during a measurement takes effect at once, and the choice is remembered.
     - **Pass-through**: turn on "Pass the input through to the speakers" to send the microphone sound straight to your speakers or headphones, with adjustable volume. To avoid howling it starts switched off each time the page opens. Headphones are recommended.
     - **Pass-through output**: in browsers that support it, such as Chrome and Edge, you can pick an output device separate from the microphone. Safari on iPhone cannot choose the output from a web page, so after pressing Start, pick AirPods or another device with the playback destination (AirPlay) button in Control Center. iOS may switch the input or output on its own, so check the microphone name shown in the top bar.
   - **Audio file**: WAV, MP3 and similar files are read in real time and measured with the same processing as the microphone. Drag and drop also works.

### View mode

Switch between **Simple** and **Detailed** at the top right. The page opens in the simple view the first time, and the view you choose is remembered by the browser.

- **Simple**: the minimum for use as a tuner. It shows only the large note name and offset (cents), the gauge, an in tune / sharp / flat line and the frequency (Hz). While the pitch is moving, that line says "Measuring…" instead. Inputs are the microphone and audio files, the only setting is the reference A4, and the window is 1 s. Nothing starts on its own; press **Start**.
- **Detailed**: every feature described here: test signal, all measurement settings, beat phase, complex beat (live), spectrum, per-harmonic results, history, comparison with the classic method, how it works and the accuracy test.

### Language

The page is available in Japanese and English. Switch with the button at the top right.

- It first follows the browser's language setting, and the language you choose is remembered by the browser.
- Add `#ja` or `#en` to the end of the URL to open it in that language (for example <https://benesuta.github.io/Tuner-v2/#en>).

### Reading the screen

Every part except the reading itself can be opened and closed by tapping its heading (**Open all** and **Close all** are also available). The open/closed state is remembered by the browser.

| Part | What it shows |
|---|---|
| Fundamental frequency | The reading (Hz) with its 1σ error, and the offset from the nearest note (cents). The detailed view also shows the harmonics used, the observed time, the inharmonicity B, the harmonic model, how the pitch behaves (steady, moving, or the depth of a vibrato) and the beat bandwidth in use |
| Beat phase | Turns of the beat against the target note, divided by the harmonic number k and overlaid. Flat lines mean you are on the target note |
| Complex beat (live) | The complex beat of a chosen harmonic, in the same three charts as the demo on the explanation page (phasor in the complex plane, cos and sin channels, phase in turns with the slope used in the measurement). It can be drawn against k × the target note or against the internal reference comb. Turn off **Show** to stop this section’s computing and drawing and reduce the load (even when on, nothing is drawn while it is closed or off screen) |
| Spectrum and reference comb | The input spectrum, the estimated noise floor and the reference frequency placed at each harmonic |
| Per-harmonic results | Frequency of each harmonic, deviation from k times the fundamental, beat SNR and status (used, rejected, off band, weak, wide swing). "Wide swing" marks harmonics left out because a vibrato swings them beyond the band |
| History | Readings over the last 20 seconds. This method (with a ±1σ band) and the classic method overlaid |

### Settings

| Setting | Default | When to change it |
|---|---|---|
| Window | 2 s | The most sound used for one reading. When the pitch moves, the window restarts from there and grows back to this length once the pitch settles. Longer: to tune a sustained tone carefully, or when there is a lot of noise (doubling it cuts the error to about 1/2.8). Shorter: when noise makes pitch movements hard to tell but you want a quick response, or for quickly decaying plucked notes. The simple view uses 1 s |
| Beat bandwidth | ±20 Hz | Narrower (±3 or ±8 Hz): when another sound plays very close to the one you measure, a few to a dozen hertz away (pitch wobble is followed less well). A wider band does not make readings noisier: the error depends on how dense the noise is right at each harmonic, not on the width of the band. When vibrato swings a harmonic to the edge of the band, it widens automatically up to ±40 Hz and returns 3 s after the swing stops. For low notes it is narrowed automatically to 1/8 of the fundamental or less |
| Max harmonics | 16 | More: more precision on sounds rich in harmonics. Fewer: high harmonics buried in noise or another sound, or upper partials that stray from the pattern (top of a piano, for example). 1: measure from the fundamental alone |
| Harmonic model | Auto | Harmonic: wind instruments, voice, electronic tones, when Auto keeps flipping. Inharmonic: strings such as piano and guitar, when the stretch B is too small for Auto to pick up |
| Note to measure | Auto | Choose a note: when several notes sound at once, such as chords, accompaniment or hum (only ±60 cents around the chosen note is searched) |
| Reference A4 | 440 Hz | When you tune to another reference pitch such as 442 Hz. Only the note names and cents change; the reading in Hz does not |

## How it works

A detailed explanation with equations and live demos, focused on complex beats, is at [how.html](https://benesuta.github.io/Tuner-v2/how.html). This section is a summary.

1. **Find the pitch roughly**
   The noise floor is subtracted from the spectrum of the last ~0.34 s, and the tool looks for the frequency where the harmonic series lines up best. Checks against octave mistakes are included. A few cents of accuracy is enough at this stage.

2. **Place a reference at each harmonic to make beats**
   A reference sine r_k is placed at the position of the k-th harmonic and multiplied with the input (heterodyning). Because it is multiplied on two channels, cos and sin, the beat is a complex number and its direction of rotation is known as well.
   A 4th-order low-pass filter then keeps only a ±fc Hz band, and the result is decimated to about 200 Hz.

3. **Get the frequency from how the beat phase turns**
   Instead of counting zero crossings, the frequency is a maximum-likelihood estimate from how the phase turns over the whole window.
   The noise level is taken from the residual to compute the error (1σ). When the first and second halves of the window disagree for a harmonic, its error is enlarged accordingly.
   The beat of the k-th harmonic turns k times as fast as the deviation of the fundamental, so higher harmonics are more sensitive to a deviation.

4. **Combine all harmonics**
   The value of each harmonic is weighted by its error and fitted to the model below.

   ```
   f_k = k · f₁ · √(1 + B·k²)
   ```

   With B = 0 it is the plain harmonic model. Harmonics that do not fit the model are dropped as outliers.
   The "fundamental frequency" shown is the first partial, f₁·√(1+B).

5. **Moving pitch and vibrato**
   Dividing each harmonic's beat phase by k and overlaying them gives the trajectory of the fundamental's phase (only harmonics whose phase can be followed above the noise are used).
   - If the trajectory bends partway, the pitch moved there, and the window restarts from that point. Until 0.15 s has passed after the bend, the previous value stays, its 1σ grows by the size of the jump, and the display says "Measuring…". The noise used to judge a bend comes from the signal strength in each block and from second differences of the trajectory.
   - While the pitch keeps moving, the lag of the window's centre behind the present (rate of change × half the window) is added to the 1σ.
   - A periodic swing between 3 and 9 Hz that shows up alike on every harmonic is treated as vibrato. The swing (up to its second harmonic) is fitted and taken out, the remaining slope gives the mean frequency, and the centre of the swing (the mean in cents) is reported. Harmonics that the swing carries beyond the band only show sidebands, so they are left out. When the swing reaches the edge of the band, the band widens automatically (up to ±40 Hz, returning 3 s after the swing stops).
   - Whether a harmonic can be measured is also judged from the noise floor of the spectrum, not only from the beat residual, because the residual counts a vibrato's swing as noise.

6. **Tracking**
   When the beats drift toward the edge of the band, the reference comb is moved to the current reading. About 16 seconds of input are kept, so the whole window can be used even right after the comb moves.
   When a note onset is detected (a block 6 dB louder than the loudest of the last 0.5 s) the window restarts from there, and when the note changes the pitch is caught again from the rough estimate. Level swings such as tremolo do not restart it.
   A value from a single harmonic and a window shorter than 0.3 s is shown only once the next value agrees with it, so that noise alone does not produce readings.

## Compared with the classic beat tuner

| | Classic beat tuner | This tool |
|---|---|---|
| Reference | 3 sines near the fundamental, ±4 Hz apart | One per harmonic (up to 24), string stretch included |
| What is read | Zero-crossing intervals of the beat envelope | Rotation of the complex beat phase (whole window) |
| Noise let in | Q=3 band-pass (tens to about 100 Hz wide) | ±3–40 Hz per harmonic |
| Moving pitch, vibrato | No special handling | The window restarts where the pitch moved; for vibrato the centre of the swing is reported |
| Harmonics, other sounds | Disturb the envelope | Filtered out, or rejected as outliers when they overlap |
| Weak or missing fundamental | Cannot measure | Derived from the other harmonics |
| Error shown | None | 1σ computed and displayed |

## Accuracy test

### Sustained tones

Synthetic 3-second signals at random frequencies between 220 and 880 Hz were measured, and the last reading was compared with the true value (48 kHz): 60 trials per condition, each condition with its own random numbers.
The classic method was given the correct note name (an advantage for it).
An error of 50 cents or more, or no value at all, counts as a failure. Errors are in cents.

- **vs. bound**: the RMS over the trials of each error divided by the smallest error theoretically possible in white noise (the Cramér–Rao bound for 2 s of observation). The closer to 1, the closer to the theoretical limit. It is not computed for pink noise or plucked notes, and where another sound is mixed in it exceeds 1, because the bound counts only the white noise. With 60 trials it varies by about ±10%.
- **Error ÷ 1σ**: the RMS of each error divided by the 1σ shown on screen. The closer to 1, the better the displayed 1σ describes the actual error.

| Condition | This method, RMS error | vs. bound | Error ÷ 1σ | Failed | Classic, RMS error | Failed |
|---|---:|---:|---:|---:|---:|---:|
| 12 harmonics, SNR 20 dB | 0.00015 | 1.12 | 1.08 | 0/60 | 0.066 | 3/60 |
| SNR 0 dB | 0.0015 | 1.00 | 0.96 | 0/60 | 0.071 | 4/60 |
| SNR −10 dB | 0.0058 | 1.07 | 0.98 | 0/60 | 0.178 | 7/60 |
| SNR −20 dB | 0.031 | 1.94 | 0.97 | 0/60 | 19.0 | 28/60 |
| Pink noise, SNR −10 dB | 0.0065 | — | 0.99 | 0/60 | 12.8 | 22/60 |
| No fundamental, SNR 0 dB | 0.00077 | 0.90 | 0.88 | 0/60 | 31.7 | 50/60 |
| Tone a semitone above (−6 dB) | 0.00045 | 0.93 | 0.85 | 0/60 | 13.1 | 16/60 |
| 6 random sines, SNR 5 dB | 0.0032 | 3.23 | 1.00 | 0/60 | 6.76 | 10/60 |
| Plucked (decaying, inharmonic) | 0.0057 | — | 1.05 | 0/60 | 0.123 | 8/60 |

SNR is the power of the whole target tone over the noise power. At SNR −20 dB detection gets close to its limit, so the error is about twice the bound.
The classic method gives no value when the offset is near the ±4 Hz spacing of its references, roughly 3 to 4.3 Hz, which is why it fails often in some conditions.
The **Recompute in this browser** button at the bottom of the page runs the same 540 trials in your browser (1 to 2 minutes).

### Moving pitch

Measured with the conditions in `tools/scen.js` (440 Hz with 12 harmonics unless stated otherwise).

| Condition | Result |
|---|---|
| +5 cent step (SNR 30 dB) | With any window from 1 to 4 s, within 0.05 cent of the new pitch 0.2 s later (0.5 s later with a 0.5 s window) |
| Rising 5 cents per second for 4 s (like turning a peg) | 0.8 cent behind when the rise ends, with 0.7 cent 1σ shown; within 0.2 cent as soon as it stops |
| Vibrato ±25 cents at 5.5 Hz (SNR 20 dB, 220–880 Hz) | RMS error from the centre of the swing 0.001 cent with a 2 s window (0.002 cent with a ±8 Hz band, which widens itself as far as needed); 0.04 cent with a 0.5 s window |
| Vibrato ±50 cents (same signals, deeper swing) | 0.006 cent |
| Tremolo at 5 Hz, 60% deep | No false onsets (the window stays at 2 s); the error is about the same as without tremolo |
| Noise alone (white and pink, 60 s each) | Never a reading |

## Tests

`test/engine.test.js` is a regression test that loads the measuring engine straight from `index.html`. It has no dependencies and runs with Node.js alone (about 20 s):

```
node test/engine.test.js
```

It checks the accuracy-test conditions, a +5 cent step, a steady glide, vibrato (with ±20 Hz and ±8 Hz bands), tremolo, noise alone, a missing fundamental and a low note (41.2 Hz). GitHub Actions runs it on every push.

`tools/` has scripts for a closer look:

- `node tools/bench.js index.html 1 60 out.json && node tools/summarize.js out.json`: runs the accuracy-test conditions any number of times and summarises the ratio to the bound and how well the 1σ matches.
- `node tools/scen.js index.html <scenario>`: step and glide (`step`), vibrato (`vib`), level changes (`am`), noise alone (`noise`), pitch range (`range`), sample rates (`fsr`), window (`win`), bandwidth (`band`), octave (`octave`), systematic error (`bias`) and CPU cost (`perf`).

## Hosting

This repository is published with GitHub Pages at <https://benesuta.github.io/Tuner-v2/>.
The meter runs from `index.html` alone; put `how.html` next to it and the two pages link to each other. It can be hosted elsewhere the same way.

- **GitHub Pages**: put `index.html` in a repository and publish it under Settings → Pages.
- **Locally**: opening the file in a browser is enough for the test signal and audio files.

The microphone needs the page to be served over https or from `localhost`.
Embedded views (iframes) may block the microphone; open the page directly in that case.

Fonts are loaded from Google Fonts. When offline, the device's own fonts are used.

## Limitations

- **Two or more sounds of similar level**: with chords or mains hum of a similar level, which note to measure is ambiguous. Choose the note under **Note to measure**.
- **Very deep vibrato**: when the swing does not fit even in the ±40 Hz band (beyond about ±50 cents above 1 kHz, for example) it cannot be followed, and a larger 1σ is shown.
- **Notes shorter than the window**: less data is available, so precision drops.
- **Scope of validation**: accuracy has been validated with synthetic signals. Systematic validation with real instrument recordings is still to be done.
- **Where it runs**: signal processing runs on the main thread. On the PC used for validation it took under a tenth of real time.

## Acknowledgements

The idea of measuring frequency with high resolution from beats comes from [BENESUTA/High-resolution-tuner](https://github.com/BENESUTA/High-resolution-tuner).
The processing in this tool and the classic method used for comparison are independent implementations that do not use its code.
