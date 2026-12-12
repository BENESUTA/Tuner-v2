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

- **Robust to noise**: the beat of each harmonic is taken from a narrow band of only ±3–20 Hz, so most of the noise never enters the measurement.
- **Works with other sounds mixed in**: harmonics that overlap another sound are rejected automatically as outliers.
- **Works with a weak or completely missing fundamental**: the fundamental is derived from the 2nd and higher harmonics.
- **Handles string inharmonicity**: for sounds such as piano or guitar, whose upper harmonics run progressively sharp, the stretch coefficient B is estimated at the same time.
- **Shows its error**: the 1σ of the reading is computed from the noise of each harmonic and displayed with the value.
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

- **Simple**: the minimum for use as a tuner. It shows only the large note name and offset (cents), the gauge, an in tune / sharp / flat line and the frequency (Hz). Inputs are the microphone and audio files, and the only setting is the reference A4. Nothing starts on its own; press **Start**.
- **Detailed**: every feature described here: test signal, all measurement settings, beat phase, complex beat (live), spectrum, per-harmonic results, history, comparison with the classic method, how it works and the accuracy test.

### Language

The page is available in Japanese and English. Switch with the button at the top right.

- It first follows the browser's language setting, and the language you choose is remembered by the browser.
- Add `#ja` or `#en` to the end of the URL to open it in that language (for example <https://benesuta.github.io/Tuner-v2/#en>).

### Reading the screen

Every part except the reading itself can be opened and closed by tapping its heading (**Open all** and **Close all** are also available). The open/closed state is remembered by the browser.

| Part | What it shows |
|---|---|
| Fundamental frequency | The reading (Hz) with its 1σ error, and the offset from the nearest note (cents) |
| Beat phase | Turns of the beat against the target note, divided by the harmonic number k and overlaid. Flat lines mean you are on the target note |
| Complex beat (live) | The complex beat of a chosen harmonic, in the same three charts as the demo on the explanation page (phasor in the complex plane, cos and sin channels, phase in turns with the slope used in the measurement). It can be drawn against k × the target note or against the internal reference comb. Turn off **Show** to stop this section’s computing and drawing and reduce the load (even when on, nothing is drawn while it is closed or off screen) |
| Spectrum and reference comb | The input spectrum, the estimated noise floor and the reference frequency placed at each harmonic |
| Per-harmonic results | Frequency of each harmonic, deviation from k times the fundamental, beat SNR, and whether it was used or rejected |
| History | Readings over the last 20 seconds. This method (with a ±1σ band) and the classic method overlaid |

### Settings

| Setting | Default | When to change it |
|---|---|---|
| Window | 2 s | Longer: to tune a sustained tone carefully, or when there is a lot of noise (doubling it cuts the error to about 1/2.8). Shorter: for sounds whose pitch moves (voice, bowed strings), quickly decaying plucked notes, or a faster response |
| Beat bandwidth | ±8 Hz | Narrower (±3 Hz): a lot of noise or another sound very close in pitch (pitch wobble is followed less well). Wider (±20 Hz): pitch that wavers, such as vibrato, or changing the pitch a lot while watching. For low notes it is narrowed automatically to 1/8 of the fundamental or less |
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

5. **Tracking**
   When the beats drift toward the edge of the band, the reference comb is moved to the current reading. About 16 seconds of input are kept, so the whole window can be used even right after the comb moves.
   When a note onset is detected the window restarts from there, and when the note changes the pitch is caught again from the rough estimate.

## Compared with the classic beat tuner

| | Classic beat tuner | This tool |
|---|---|---|
| Reference | 3 sines near the fundamental, ±4 Hz apart | One per harmonic (up to 24), string stretch included |
| What is read | Zero-crossing intervals of the beat envelope | Rotation of the complex beat phase (whole window) |
| Noise let in | Q=3 band-pass (tens to about 100 Hz wide) | ±3–20 Hz per harmonic |
| Harmonics, other sounds | Disturb the envelope | Filtered out, or rejected as outliers when they overlap |
| Weak or missing fundamental | Cannot measure | Derived from the other harmonics |
| Error shown | None | 1σ computed and displayed |

## Accuracy test

Synthetic 3-second signals at random frequencies between 220 and 880 Hz were measured, and the last reading was compared with the true value (4 runs per condition, 48 kHz).
The classic method was given the correct note name (an advantage for it).
An error of 50 cents or more, or no value at all, counts as a failure. Errors are in cents.

| Condition | This method, RMS error | Failed | Classic, RMS error | Failed |
|---|---:|---:|---:|---:|
| 12 harmonics, SNR 20 dB | 0.00004 | 0/4 | 0.0108 | 0/4 |
| SNR 0 dB | 0.00045 | 0/4 | 0.107 | 0/4 |
| SNR −10 dB | 0.0010 | 0/4 | 0.266 | 0/4 |
| SNR −20 dB | 0.0179 | 0/4 | 10.5 | 1/4 |
| Pink noise, SNR −10 dB | 0.0023 | 0/4 | 1.515 | 1/4 |
| No fundamental, SNR 0 dB | 0.00025 | 0/4 | 34.7 | 0/4 |
| Tone a semitone above (−6 dB) | 0.00011 | 0/4 | 21.8 | 1/4 |
| 6 random sines, SNR 5 dB | 0.00022 | 0/4 | 0.222 | 1/4 |
| Plucked (decaying, inharmonic) | 0.0053 | 0/4 | 0.0649 | 1/4 |

SNR is the power of the whole target tone over the noise power.
The **Recompute in this browser** button at the bottom of the page runs the same test in your browser (it takes about 10 seconds).
Over repeated runs, the displayed error (1σ) was checked to match the actual spread of the errors closely.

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
- **Vibrato**: the average over the window is reported.
- **Notes shorter than the window**: less data is available, so precision drops.
- **Scope of validation**: accuracy has been validated with synthetic signals. Systematic validation with real instrument recordings is still to be done.
- **Where it runs**: signal processing runs on the main thread. On the PC used for validation it took under a tenth of real time.

## Acknowledgements

The idea of measuring frequency with high resolution from beats comes from [BENESUTA/High-resolution-tuner](https://github.com/BENESUTA/High-resolution-tuner).
The processing in this tool and the classic method used for comparison are independent implementations that do not use its code.
