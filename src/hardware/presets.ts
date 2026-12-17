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
    id: 'electrolab-showcase',
    board: 'electrolab',
    title: 'ElectroLab LCD, Matrix & NeoPixel',
    summary: 'Drives the real LCD 1602 I2C, 8×8 LED Matrix, RGB LED, WS2812 NeoPixel, D-pad LEDs, and piezo buzzer.',
    code: `#include <ElectroLab.h>

void setup() {
  Serial.begin(9600);
  lcdInit(16, 2, 0x27);
  matrixInit(0x70);
  neoInit(6, 1);
  lcdPrint(0, 0, "ElectroLab Live!");
}

void loop() {
  matrixIcon("heart");
  setRgbLed(9, 10, 11, 255, 60, 180);
  neoSetPixel(0, 0, 210, 255);
  elSetLed(0, HIGH);
  lcdPrint(0, 1, "Heart + Cyan LED");
  tone(8, 523, 180);
  delay(260);
  elSetLed(0, LOW);
  matrixIcon("smile");
  setRgbLed(9, 10, 11, 40, 230, 110);
  neoSetPixel(0, 255, 160, 0);
  elSetLed(3, HIGH);
  lcdPrint(0, 1, "Smile + Gold LED");
  delay(260);
  elSetLed(3, LOW);
}`,
  },
  {
    id: 'electrolab-christmas-tree',
    board: 'electrolab',
    title: 'Christmas Tree 8×8 (Árbol de Navidad)',
    summary: 'Draws a Christmas tree on the 8×8 LED Matrix and blinks the star at the top.',
    code: `#include <ElectroLab.h>

void setup() {
  matrixInit(0x70);
  matrixPixel(3, 0, HIGH);
  matrixPixel(2, 1, HIGH);
  matrixPixel(3, 1, HIGH);
  matrixPixel(4, 1, HIGH);
  matrixPixel(1, 2, HIGH);
  matrixPixel(2, 2, HIGH);
  matrixPixel(3, 2, HIGH);
  matrixPixel(4, 2, HIGH);
  matrixPixel(5, 2, HIGH);
  matrixPixel(2, 3, HIGH);
  matrixPixel(3, 3, HIGH);
  matrixPixel(4, 3, HIGH);
  matrixPixel(1, 4, HIGH);
  matrixPixel(2, 4, HIGH);
  matrixPixel(3, 4, HIGH);
  matrixPixel(4, 4, HIGH);
  matrixPixel(5, 4, HIGH);
  matrixPixel(0, 5, HIGH);
  matrixPixel(1, 5, HIGH);
  matrixPixel(2, 5, HIGH);
  matrixPixel(3, 5, HIGH);
  matrixPixel(4, 5, HIGH);
  matrixPixel(5, 5, HIGH);
  matrixPixel(6, 5, HIGH);
  matrixPixel(3, 6, HIGH);
  matrixPixel(2, 7, HIGH);
  matrixPixel(3, 7, HIGH);
  matrixPixel(4, 7, HIGH);
}

void loop() {
  matrixPixel(3, 0, LOW);
  delay(350);
  matrixPixel(3, 0, HIGH);
  delay(350);
}`,
  },
  {
    id: 'electrolab-robotics',
    board: 'electrolab',
    title: 'ElectroLab Ultrasonic, Servo & Stepper',
    summary: 'Measures HC-SR04 distance, sweeps the 9g Servo 0–180°, steps the 28BYJ-48 motor, and logs to LCD & microSD.',
    code: `#include <ElectroLab.h>

void setup() {
  Serial.begin(9600);
  lcdInit(16, 2, 0x27);
  rtcSetTime(14, 30, 0);
  lcdPrint(0, 0, "Sonar & Motors");
}

void loop() {
  int dist = readSensor("ultrasonic", 7, 8);
  lcdPrint(0, 1, String("Dist: ") + dist + " cm");
  servoWrite(6, 45);
  stepperMove(1, 12, 512);
  delay(220);
  servoWrite(6, 150);
  stepperMove(1, 12, 512);
  sdWrite("sonar.csv", dist);
  delay(220);
}`,
  },
  {
    id: 'electrolab-thermal-fan',
    board: 'electrolab',
    title: 'Thermal Station (TMP36 / Stepper / LCD)',
    summary: 'Reads ElectroLab sensor A1, scales speed to Motor M1, updates LCD readout, and warns via LED L7 + buzzer.',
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

