# Tuning-Fork Thermometer

[日本語](README.md) | English

**Live page: <https://benesuta.github.io/Tuner-v2/thermometer/>**
(published with this repository's GitHub Pages; open it in a browser and it works right away.)

A tuning fork's frequency shifts slightly with temperature: about −0.01 %/K for a steel fork (roughly −90 to −120 ppm/K), or about 0.044 Hz per kelvin for an A440 fork.
This tool turns that small effect around. It measures the fork's frequency with high resolution from the phase of a beat, and converts it into **the temperature of the fork** with a calibrated temperature curve.

The frequency measurement is the complex beat-phase estimation of the [Harmonic Beat Frequency Meter](../README.en.md) in the same repository, rebuilt for measuring the temperature of a tuning fork.
The tool is a single HTML file (`index.html`): no server-side processing and no external libraries.

## Features

- **High resolution**: for each strike, the frequency is a maximum-likelihood estimate over the whole decaying sound. With a sound 40 dB above the noise floor ringing for a few seconds, the statistical scatter is about 10⁻⁵ Hz (below 0.001 K for a steel A440 fork).
- **Honest error bars**: the frequency error (1σ) is computed from the noise floor measured by "noise-only" channels on both sides of the fork. The temperature error is shown split into "meas." (scatter caused by noise) and "cal." (calibration points and curve model).
- **Calibration**: a single point is enough to begin; with more points the temperature coefficient and the curvature (quadratic term) are estimated too. With only two points, the uncertainty from the unknown curvature is included in the ±.
- **The device clock error cancels**: frequencies are referred to the device clock, which is off by some tens of ppm, but calibrating on the same device cancels this. On another device, "One-point correction" re-aligns it.
- **Automatic strike segmentation**: each strike is detected and measured on its own, skipping the disturbed part right after it. Temperature changes during a strike and phase steps from re-strikes or movement are detected too.
- **Record**: the temperature of each strike is shown as a chart and a table, and can be saved as CSV.

## How to use

1. Open the live page <https://benesuta.github.io/Tuner-v2/thermometer/>. Opening a local copy of `thermometer/index.html` also works.
2. Under "Fork and calibration", set the fork's **nominal frequency** (e.g. 440 Hz) and **material**. Several forks can be registered.
3. Choose "Mic" in the top bar, press "Start" and strike the fork.
   - Stand the fork in a holder or on a resonance box, or ring it on a table, close to the microphone, and **keep it still while it rings**.
   - The screen is kept on while measuring (where the browser supports it).
4. Add calibration points (see "Calibration" below).
5. From then on, just strike the fork: a temperature is shown and recorded for every strike.

There are three inputs.

- **Test signal**: a synthesized virtual steel fork, +150 ppm off its nominal frequency, with a temperature coefficient of −100 ppm/K and curvature of −0.2 ppm/K² (around 20 °C), recorded by a device whose clock runs +25 ppm fast. You can change the true temperature, its rate of change, the strike interval, the decay, the noise and mains hum. Without calibration it reads a little over 1 K off; take calibration points with the true temperature as the reference and watch it come right (the "True" button fills in the true temperature).
- **Mic**: captured with echo cancellation, noise suppression and auto gain turned off. Browser permission is required. The microphone can be chosen from a list.
- **Audio file**: a recording of a fork is measured with the same processing as the microphone. With "Process quickly" on, it does not wait in real time. Frequencies are referred to the file's sample rate, so they include the clock error of the recording device.

### Calibration

1. Put a trusted thermometer next to the fork and let both settle (a metal fork can take tens of minutes to reach the surrounding temperature).
2. Strike and measure the fork a few times.
3. Enter the thermometer's reading as "Reference temperature" and its uncertainty as "Thermometer uncertainty", then press "Use as calibration point". The mean of the latest 1, 3 or 5 readings becomes a calibration point. You are warned if those readings disagree in temperature.
4. Repeat at other temperatures. **Three or more points spanning the range you measure** is ideal.

| Points | How the temperature is found | Typical uncertainty |
|---|---|---|
| none | nominal frequency taken as the value at 20 °C, material coefficient | about ± 10 K (fork-to-fork variation and the device clock) |
| 1 | from that point, with the material coefficient (±25 %) | grows away from the point |
| 2 | coefficient measured; curvature assumed 0 ± 0.3 ppm/K² (steel) | ±0.1–0.2 K remains even between the points |
| 3 or more | coefficient and curvature measured | set by the calibration points (0.01 K is possible) |

"Shape of the curve" can normally stay at "Auto (curvature estimated)". "Straight line" fixes the curvature at 0; "Quadratic" fits it with no prior assumption (3+ points).

**One-point correction**: on another device or at another sample rate, the device clock error changes. Measure at a known temperature, then press it: the shape of the curve is kept and the frequency of every calibration point is re-aligned. Fork data can be moved to another device with "Export" and "Import" (JSON).

**Set baseline**: takes the current value as a baseline and shows the temperature difference from it. Calibration offsets cancel in the difference, so this is useful for following small relative changes.

### Language

Japanese and English are supported; switch with the button at the top right. The first view follows the browser's language, and the choice is remembered. Append `#ja` or `#en` to the URL to open in that language.

### What the screen shows

| Item | Content |
|---|---|
| Fork temperature | temperature with its 1σ uncertainty (meas. / cal. breakdown), frequency, difference from the baseline, state of the current strike, signal level (dB above the noise floor), temperature change during the strike, sensitivity (Hz/K) |
| Temperature record | the temperature of each strike; bars are the measurement scatter (1σ). With the test signal, the true temperature is drawn dotted |
| This strike | level, and what is left of the beat phase after turning it back at the measured frequency. Flat means a constant frequency; a bow means a temperature change; a step means a re-strike or movement |
| Spectrum | spectrum of the input with its noise floor, the search range and the frequency being followed |
| Readings | time, temperature, frequency, errors, length used, SNR and notes for each strike. Temperatures are recomputed with the current calibration. Save as CSV |

Every section opens and closes from its heading, and the state is remembered. Forks, calibration points, readings (up to 2000) and settings are kept in the browser (localStorage).

### Settings

| Setting | Default | When to change it |
|---|---|---|
| Search range | ±3 % of nominal | narrower when hum or another sound is nearby; "Strongest sound (auto)" for a fork of unknown nominal frequency |
| Ignore after a strike | 1 s | longer if you strike hard or the start of a strike disagrees with the rest; shorter for forks that die away fast. Use the same value for calibrating and measuring |
| Longest single reading | 30 s | sounds that keep ringing are cut into pieces of this length; shorter to follow changes of a sustained tone closely |
| Beat bandwidth | ±4 Hz | narrower when hum is very close; wider when the frequency moves a lot |
| Measure sustained tones | off | for tones that keep sounding without being struck, such as an electrically driven fork |

## Accuracy and error sources

| Source | Typical size | What to do |
|---|---|---|
| Noise (statistical error) | below 0.001 K in good conditions | shown as "meas."; quiet room, close to the microphone |
| Device clock error | tens of ppm (several kelvin) | cancels when calibrated on the same device; after changing device, use one-point correction |
| Curvature with a 2-point calibration | ±0.1–0.2 K between the points | calibrate at 3 or more temperatures |
| Movement of fork or microphone (Doppler effect) | about 0.3 K per 1 cm/s (steel A440) | keep still while it rings |
| Body heat, temperature differences inside the fork | depends | let it settle; if you hold it, hold the very end of the stem briefly |
| Striking, resonance box | depends | strike the same way when calibrating and measuring |
| Temperature change of the device itself | shifts its clock slightly | keep the device near its calibration temperature |

The ± shown is 1σ (about 68 %). What is measured is the temperature of the fork itself, not of the surrounding air.

## How it works

1. **Make a beat**: multiplying the fork's sound by a reference sine of almost the same frequency leaves a slow "beat" turning at the difference frequency. It is taken on two channels, cos and sin (a complex number), so the direction of rotation is known. The sound is first slowed down within a wide ±200 Hz band and decimated to about 2 kHz, then a 4th-order Butterworth filter of ±4 Hz keeps only the neighbourhood of the fork, decimated to about 50 Hz.
2. **Noise floor**: four "noise-only" channels with the same filter sit at ±75 Hz and ±109 Hz from the fork. The noise floor is the mean of the middle two of the four, so hum or another sound in any one channel has little effect.
3. **Strike detection and segmentation**: a sudden change of the beat within 0.1 s (compared with a prediction from the beat's own rotation), or a level rise of 6 dB within 0.25 s (a ringing fork only decays), starts a new strike. The part right after a strike is skipped, and the sound until it sinks into the noise makes one reading.
4. **Frequency estimate**: the peak of a periodogram weighted by the decaying amplitude, refined on the exact discrete-time Fourier transform (equivalent to a maximum-likelihood estimate of the weighted phase slope). The error is the Cramér–Rao bound computed from the noise floor. The value is recorded as the frequency at the amplitude-weighted time, with the filter delay removed.
5. **Checks**: if the first and second halves disagree beyond their errors, the temperature is taken to be changing: the error is widened and the rate of change is shown. If the whole-window value disagrees with the mean of the two halves, a phase step is assumed and the error is widened.
6. **Into a temperature**: the relation is written as f(T) = F₀·{1 + (c₀ + c₁x + c₂x²)×10⁻⁶}, x = T − T̄, and fitted to the calibration points by weighted least squares. The thermometer uncertainty is converted into a frequency error with the coefficient. The coefficient has the material's value ±25 %, and the curvature 0 ± 0.3 ppm/K² (steel), as weak prior knowledge. The uncertainty is propagated from the measurement error and the covariance of the fit.

## Verification

The measurement code (`src/dsp.js`) is plain JavaScript with no DOM, so it runs in Node.

```
node thermometer/test/run.js          # everything (1–2 minutes)
node thermometer/test/run.js quick    # fewer Monte Carlo runs
```

With synthesized fork sounds, the tests check that:

- there is no bias, and the reported error (σ) matches the actual scatter (over 180 independent strikes, the standard deviation of error/σ is 0.97–1.02)
- 64 to 4096 Hz, 44.1 / 48 / 96 kHz, noise levels, mains hum, fast decay and bandwidth settings all work
- strikes are segmented without false or missed detections, long rings are split, sustained tones are measured, and segmentation recovers from sudden temperature steps
- temperature change during a strike is detected with the right rate
- phase steps (3–40° without any change in level) are either segmented or reflected in the error
- calibration works with no point, 1, 2 and many points, straight line / auto / quadratic, a fork whose coefficient differs from its material, absorbing the device clock error, and end to end from calibration to measurement

In a browser (headless Chrome), the flow from calibration to measurement with the test signal, audio files, the microphone (virtual device), CSV and JSON export and import, the language switch, and the absence of overflow and layout shift at iPhone SE width have been checked. Testing on a real iPhone with Safari and with a real fork is still to come.

## Files and build

| File | Content |
|---|---|
| `index.html` | the single published file (build output) |
| `src/dsp.js` | measurement engine, test signal and temperature model (also runs in Node) |
| `src/app.js` | page logic |
| `src/i18n.js` | English text and the text written by the script (the static Japanese text is in the HTML) |
| `src/style.css`, `src/index.src.html`, `src/icons.html` | styles, page skeleton, icons |
| `build.py` | `python3 thermometer/build.py` assembles `index.html` from `src/` |
| `test/run.js` | tests |

## Limitations

- It measures the temperature of the fork itself; you have to wait for the fork to reach the surrounding temperature.
- Temperature accuracy is set by the calibration. Uncalibrated, it is only a rough guide of about ± 10 K.
- Calibration belongs to a device (and sample rate). On another device, a one-point correction is needed.
- Forks made of materials whose frequency hardly changes with temperature (such as Elinvar) cannot be used.
- The microphone needs browser permission. Where it is blocked, such as inside embedded views, open the page on an https site or locally. The test signal and audio files work everywhere.
- Microphone capture may stop when the screen turns off or the browser goes to the background.

## Acknowledgements

The idea of measuring frequency with high resolution from beats comes from [BENESUTA/High-resolution-tuner](https://github.com/BENESUTA/High-resolution-tuner).
