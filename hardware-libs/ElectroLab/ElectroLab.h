#ifndef ELECTROLAB_H
#define ELECTROLAB_H

#include <Arduino.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_LEDBackpack.h>
#include <LiquidCrystal_I2C.h>
#include <Adafruit_NeoPixel.h>
#include <Servo.h>
#include <Stepper.h>

// ---------------- 8x8 I2C LED Matrix (HT16K33 @ 0x70) ----------------
static Adafruit_8x8matrix _elMatrix;
static bool _elMatrixReady = false;

inline void matrixInit(uint8_t addr = 0x70) {
  _elMatrix.begin(addr);
  _elMatrix.setBrightness(8);
  _elMatrix.clear();
  _elMatrix.writeDisplay();
  _elMatrixReady = true;
}

inline void matrixPixel(int x, int y, uint8_t state) {
  if (!_elMatrixReady) {
    matrixInit(0x70);
  }
  if (x >= 0 && x < 8 && y >= 0 && y < 8) {
    _elMatrix.drawPixel(x, y, state ? LED_ON : LED_OFF);
    _elMatrix.writeDisplay();
  }
}

inline void matrixIcon(const char* icon) {
  if (!_elMatrixReady) {
    matrixInit(0x70);
  }
  static const uint8_t PROGMEM _heart[8] = {
    0x00, 0x66, 0xff, 0xff, 0xff, 0x7e, 0x3c, 0x18
  };
  static const uint8_t PROGMEM _smile[8] = {
    0x3c, 0x42, 0xa5, 0x81, 0xa5, 0x99, 0x42, 0x3c
  };
  static const uint8_t PROGMEM _arrow[8] = {
    0x18, 0x3c, 0x7e, 0xff, 0x18, 0x18, 0x18, 0x18
  };
  _elMatrix.clear();
  if (strcmp(icon, "heart") == 0) {
    _elMatrix.drawBitmap(0, 0, _heart, 8, 8, LED_ON);
  } else if (strcmp(icon, "smile") == 0) {
    _elMatrix.drawBitmap(0, 0, _smile, 8, 8, LED_ON);
  } else if (strcmp(icon, "arrow") == 0) {
    _elMatrix.drawBitmap(0, 0, _arrow, 8, 8, LED_ON);
  }
  _elMatrix.writeDisplay();
}

// ---------------- LCD 1602 I2C (0x27) ----------------
static LiquidCrystal_I2C* _elLcd = nullptr;

inline void lcdInit(uint8_t cols = 16, uint8_t rows = 2, uint8_t addr = 0x27) {
  if (_elLcd != nullptr) {
    delete _elLcd;
  }
  _elLcd = new LiquidCrystal_I2C(addr, cols, rows);
  _elLcd->init();
  _elLcd->backlight();
  _elLcd->clear();
}

inline void lcdClear() {
  if (_elLcd != nullptr) {
    _elLcd->clear();
  }
}

inline void lcdPrint(uint8_t col, uint8_t row, const String& text) {
  if (_elLcd == nullptr) {
    lcdInit(16, 2, 0x27);
  }
  _elLcd->setCursor(col, row);
  _elLcd->print(text);
}

inline void lcdPrint(uint8_t col, uint8_t row, const char* text) {
  lcdPrint(col, row, String(text));
}

inline void lcdPrint(uint8_t col, uint8_t row, int val) {
  lcdPrint(col, row, String(val));
}

inline void lcdPrint(uint8_t col, uint8_t row, long val) {
  lcdPrint(col, row, String(val));
}

// ---------------- WS2812 NeoPixel ----------------
static Adafruit_NeoPixel* _elNeo = nullptr;

inline void neoInit(uint8_t pin, uint16_t count = 1) {
  if (_elNeo != nullptr) {
    delete _elNeo;
  }
  _elNeo = new Adafruit_NeoPixel(count, pin, NEO_GRB + NEO_KHZ800);
  _elNeo->begin();
  _elNeo->show();
}

inline void neoSetPixel(uint16_t index, uint8_t r, uint8_t g, uint8_t b) {
  if (_elNeo == nullptr) {
    neoInit(6, 1);
  }
  _elNeo->setPixelColor(index, _elNeo->Color(r, g, b));
  _elNeo->show();
}

inline void neoAction(const char* action) {
  if (_elNeo == nullptr) return;
  if (strcmp(action, "clear") == 0) {
    _elNeo->clear();
  } else if (strcmp(action, "rainbow") == 0) {
    uint16_t n = _elNeo->numPixels();
    for (uint16_t i = 0; i < n; i++) {
      uint16_t hue = (uint16_t)((i * 65536UL) / (n > 0 ? n : 1));
      _elNeo->setPixelColor(i, _elNeo->gamma32(_elNeo->ColorHSV(hue)));
    }
  }
  _elNeo->show();
}

// ---------------- RGB LED, Digital Bank, Buzzer, Servo, Stepper ----------------
inline void setRgbLed(uint8_t pinR, uint8_t pinG, uint8_t pinB, uint8_t r, uint8_t g, uint8_t b) {
  pinMode(pinR, OUTPUT);
  pinMode(pinG, OUTPUT);
  pinMode(pinB, OUTPUT);
  analogWrite(pinR, r);
  analogWrite(pinG, g);
  analogWrite(pinB, b);
}

inline void elSetLed(uint8_t ch, uint8_t state) {
  uint8_t pin = (ch <= 7) ? (uint8_t)(2 + ch) : ch;
  pinMode(pin, OUTPUT);
  digitalWrite(pin, state ? HIGH : LOW);
}

inline void elSetMotor(uint8_t ch, int speed) {
  uint8_t pin = (ch == 2) ? 5 : 3;
  pinMode(pin, OUTPUT);
  analogWrite(pin, constrain(speed, 0, 255));
}

inline void elSetMotor(const char* ch, int speed) {
  uint8_t num = (ch && (ch[0] == 'M' || ch[0] == 'm') && ch[1] == '2') ? 2 : 1;
  elSetMotor(num, speed);
}

inline void dcMotorRun(uint8_t ch, const char* dir, int speed) {
  uint8_t pin = (ch == 2) ? 5 : 3;
  pinMode(pin, OUTPUT);
  if (dir && strcmp(dir, "STOP") == 0) {
    analogWrite(pin, 0);
  } else {
    analogWrite(pin, constrain(speed, 0, 255));
  }
}

static Servo _elServo;
static int8_t _elServoPin = -1;

inline void servoWrite(uint8_t pin, int angle) {
  if (_elServoPin != (int8_t)pin) {
    if (_elServoPin != -1) _elServo.detach();
    _elServo.attach(pin);
    _elServoPin = (int8_t)pin;
  }
  _elServo.write(constrain(angle, 0, 180));
}

inline void stepperMove(uint8_t motor, int rpm, int steps) {
  (void)motor;
  static Stepper _elStepper(2048, 4, 6, 5, 7);
  _elStepper.setSpeed(max(1, rpm));
  _elStepper.step(steps);
}

inline void elSevenSeg(int val) {
  if (_elLcd != nullptr) {
    _elLcd->setCursor(0, 1);
    _elLcd->print("7SEG: ");
    _elLcd->print(val);
    _elLcd->print("   ");
  }
}

// ---------------- Sensors & Comms Helpers ----------------
inline int readSensor(const char* kind, uint8_t pin1, uint8_t pin2 = 255) {
  if (strcmp(kind, "ultrasonic") == 0 && pin2 != 255) {
    pinMode(pin1, OUTPUT);
    pinMode(pin2, INPUT);
    digitalWrite(pin1, LOW);
    delayMicroseconds(2);
    digitalWrite(pin1, HIGH);
    delayMicroseconds(10);
    digitalWrite(pin1, LOW);
    long dur = pulseIn(pin2, HIGH, 25000UL);
    return (int)(dur * 0.0343 / 2.0);
  }
  if (strcmp(kind, "button") == 0 || strcmp(kind, "tilt") == 0) {
    pinMode(pin1, INPUT_PULLUP);
    return digitalRead(pin1);
  }
  return analogRead(pin1);
}

inline void rtcSetTime(uint8_t h, uint8_t m, uint8_t s) {
  (void)h; (void)m; (void)s;
}

inline void sdWrite(const char* file, const String& text) {
  (void)file; (void)text;
}

inline void sdWrite(const char* file, int val) {
  (void)file; (void)val;
}

inline void btBegin(uint8_t rx, uint8_t tx, long baud) {
  (void)rx; (void)tx; (void)baud;
}

inline void btSend(const String& text) {
  Serial.println(text);
}

inline void wifiConnect(const char* ssid, const char* pass) {
  (void)ssid; (void)pass;
}

inline void iotSend(const char* service, const char* field, int val) {
  (void)service; (void)field; (void)val;
}

inline void irSend(uint8_t pin, const char* proto, uint32_t code) {
  (void)pin; (void)proto; (void)code;
}

#endif
