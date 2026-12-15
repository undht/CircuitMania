import type { SketchPreset } from './types';

export const SKETCH_PRESETS: SketchPreset[] = [
  {
    id: 'arduino-traffic',
    board: 'arduino-uno',
    title: 'Traffic Light & Buzzer',
    summary: 'Cycles Red, Yellow, and Green LEDs on D13/D12/D11 with an acoustic crosswalk beep on D8 and Serial log.',
    code: `void setup() {
  Serial.begin(9600);
  pinMode(13, OUTPUT);
  pinMode(12, OUTPUT);
  pinMode(11, OUTPUT);
  pinMode(8, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  Serial.println("STOP - Red LED");
  delay(600);
  digitalWrite(13, LOW);
  digitalWrite(11, HIGH);
  tone(8, 880, 180);
  Serial.println("GO - Green LED");
  delay(500);
  digitalWrite(11, LOW);
  digitalWrite(12, HIGH);
  delay(250);
  digitalWrite(12, LOW);
}`,
  },
  {
    id: 'arduino-pwm-servo',
    board: 'arduino-uno',
    title: 'PWM Fade & Servo Sweep',
    summary: 'Uses a repeat loop to ramp PWM brightness on Blue LED (D9) and sweeps the servo arm on D6.',
    code: `void setup() {
  pinMode(9, OUTPUT);
  pinMode(6, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  for (int i = 0; i < 4; i++) {
    int duty = i * 80;
    analogWrite(9, duty);
    int angle = i * 55;
    servoWrite(6, angle);
    delay(180);
  }
  analogWrite(9, 0);
  servoWrite(6, 0);
  delay(300);
}`,
  },
  {
    id: 'arduino-sensor-alarm',
    board: 'arduino-uno',
    title: 'Potentiometer Threshold Alarm',
    summary: 'Reads analog dial A0 and triggers the Red LED (D13) and piezo buzzer (D8) whenever voltage exceeds 2.5V.',
    defaultInputs: {
      analogs: { A0: 740, A1: 512, A2: 320 },
    },
    code: `void setup() {
  Serial.begin(9600);
  pinMode(13, OUTPUT);
  pinMode(11, OUTPUT);
  pinMode(8, OUTPUT);
}

void loop() {
  int dial = analogRead(A0);
  if (dial > 512) {
    digitalWrite(13, HIGH);
    digitalWrite(11, LOW);
    tone(8, 660, 200);
    Serial.println("ALERT: High Voltage");
  } else {
    digitalWrite(13, LOW);
    digitalWrite(11, HIGH);
    noTone(8);
    Serial.println("OK: Nominal");
  }
  delay(400);
}`,
  },
  {
    id: 'arduino-blink',
    board: 'arduino-uno',
    title: 'Classic D13 Blink',
    summary: 'Minimal 1 Hz square wave on built-in LED pin D13 — ideal for inspecting timing waveforms.',
    code: `void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(500);
  digitalWrite(13, LOW);
  delay(500);
}`,
  },
  {
    id: 'electrolab-chaser',
    board: 'electrolab',
    title: 'ElectroLab LED Bank & 7-Seg',
    summary: 'Walks across ElectroLab LEDs L0–L3, displays the active channel on the 7-segment readout, and pulses Motor M1.',
    code: `#include <ElectroLab.h>

void setup() {
  Serial.begin(9600);
  elSevenSeg(0);
  elSetMotor(1, 0);
}

void loop() {
  for (int i = 0; i < 4; i++) {
    elSetLed(i, HIGH);
    elSevenSeg(i + 1);
    elSetMotor(1, (i + 1) * 60);
    delay(220);
    elSetLed(i, LOW);
  }
  Serial.println("Cycle Complete");
  delay(300);
}`,
  },
  {
    id: 'electrolab-thermal-fan',
    board: 'electrolab',
    title: 'Thermal Fan & Sensor Control',
    summary: 'Reads ElectroLab sensor A1, scales speed to Motor M1, updates the 7-segment temperature display, and warns via LED L7 + buzzer.',
    defaultInputs: {
      analogs: { A0: 640, A1: 780, A2: 320 },
    },
    code: `#include <ElectroLab.h>

void setup() {
  Serial.begin(9600);
  elSevenSeg(24);
}

void loop() {
  int sensor = analogRead(A1);
  int tempC = map(sensor, 0, 1023, 18, 65);
  elSevenSeg(tempC);
  if (tempC > 40) {
    elSetLed(7, HIGH);
    elSetLed(0, LOW);
    elSetMotor(1, 220);
    tone(8, 520, 160);
    Serial.println("COOLING: High Fan");
  } else {
    elSetLed(7, LOW);
    elSetLed(0, HIGH);
    elSetMotor(1, 80);
    Serial.println("NORMAL: Low Fan");
  }
  delay(350);
}`,
  },
  {
    id: 'electrolab-synth',
    board: 'electrolab',
    title: 'ElectroLab Melody & Strobe',
    summary: 'Plays a 3-note piezo chime on the ElectroLab synth module while flashing alternating logic LEDs.',
    code: `#include <ElectroLab.h>

void setup() {
  elSevenSeg(88);
}

void loop() {
  elSetLed(0, HIGH);
  elSetLed(2, HIGH);
  tone(8, 440, 180);
  elSevenSeg(44);
  delay(120);
  elSetLed(0, LOW);
  elSetLed(2, LOW);
  elSetLed(1, HIGH);
  elSetLed(3, HIGH);
  tone(8, 587, 180);
  elSevenSeg(58);
  delay(120);
  elSetLed(1, LOW);
  elSetLed(3, LOW);
}`,
  },
];

export function getPresetsForBoard(board: 'arduino-uno' | 'electrolab'): SketchPreset[] {
  return SKETCH_PRESETS.filter((p) => p.board === board);
}

export function getBlankSketchCode(board: 'arduino-uno' | 'electrolab'): string {
  if (board === 'electrolab') {
    return `#include <ElectroLab.h>

void setup() {
}

void loop() {
}`;
  }
  return `void setup() {
}

void loop() {
}`;
}

