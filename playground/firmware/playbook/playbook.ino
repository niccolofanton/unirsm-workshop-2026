/*
  PLAYBOOK · firmware unico per Arduino Nano
  -------------------------------------------
  Lo stesso sketch va su tutti i Nano. Ogni gruppo collega 1, 2 o tutti i sensori:
  l'app mostra solo quelli che rispondono.

  Collegamenti
    Encoder EC11    A -> D5, B -> D6, C (centrale) -> GND, pulsante -> A0 e GND (niente 5V)
    HC-SR04         VCC -> 5V, Trig -> D2, Echo -> D3, GND -> GND
    PIR HC-SR501    VCC -> 5V, OUT -> D4, GND -> GND
    MPU6050 GY-521  VCC -> 5V, GND -> GND, SCL -> A5, SDA -> A4

  Uscita seriale (115200 baud), una riga ogni ~30 ms:
    enc:12,btn:0,clk:3,dist:34.2,pir:0,roll:1.2,pitch:-3.4,yaw:12.0
  enc = scatti con segno, btn = pulsante premuto, clk = numero di clic
  dist:-1 = nessuna eco (sensore assente o oggetto fuori portata)
  roll/pitch/yaw compaiono solo se l'IMU viene trovata all'avvio.

  Nessuna libreria esterna: serve solo Wire, già inclusa nell'IDE.
*/

#include <Wire.h>

const uint8_t ENC_A_PIN = 5;  // PD5
const uint8_t ENC_B_PIN = 6;  // PD6
const uint8_t ENC_SW_PIN = A0; // PC0, usato come ingresso digitale
const uint8_t TRIG_PIN = 2;
const uint8_t ECHO_PIN = 3;
const uint8_t PIR_PIN  = 4;
const uint8_t MPU_ADDR = 0x68;

const unsigned long PERIOD_MS = 30;    // ~33 letture al secondo
const unsigned long ECHO_TIMEOUT = 25000; // µs, circa 4 m
const float GYRO_LSB = 32.8;  // per °/s, scala ±1000

bool imuOk = false;
float q0 = 1, q1 = 0, q2 = 0, q3 = 0; // orientamento (quaternione)
float gxOff = 0, gyOff = 0, gzOff = 0;
unsigned long lastImuMicros = 0;
unsigned long lastSend = 0;

// ------------------------------------------------------------------ encoder
// Letto a interrupt, per non perdere scatti.
volatile long encPos = 0;
volatile uint8_t encState = 3;
volatile int8_t encAcc = 0;
volatile unsigned int clicks = 0;
volatile unsigned long lastSwEdge = 0;

const int8_t QUAD[16] = {0, -1, 1, 0, 1, 0, 0, -1, -1, 0, 0, 1, 0, 1, -1, 0};

ISR(PCINT2_vect) { // D5, D6
  uint8_t s = (PIND >> 5) & 3;
  encAcc += QUAD[(encState << 2) | s];
  encState = s;
  if (s == 3) { // a riposo i due contatti sono aperti: fine dello scatto
    if (encAcc >= 2) encPos++;
    else if (encAcc <= -2) encPos--;
    encAcc = 0;
  }
}

ISR(PCINT1_vect) { // A0: conta le pressioni, ignorando i rimbalzi
  unsigned long now = millis();
  if (!(PINC & 1) && now - lastSwEdge > 30) clicks++;
  lastSwEdge = now;
}

void encoderInit() {
  pinMode(ENC_A_PIN, INPUT_PULLUP);
  pinMode(ENC_B_PIN, INPUT_PULLUP);
  pinMode(ENC_SW_PIN, INPUT_PULLUP);
  delay(2);
  encState = (PIND >> 5) & 3;
  PCMSK2 |= _BV(PCINT21) | _BV(PCINT22);
  PCMSK1 |= _BV(PCINT8);
  PCIFR = _BV(PCIF1) | _BV(PCIF2); // scarta gli eventi dell'avvio
  PCICR |= _BV(PCIE1) | _BV(PCIE2);
}

// ------------------------------------------------------------------ MPU6050
void mpuWrite(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(reg);
  Wire.write(val);
  Wire.endTransmission();
}

bool mpuRead(int16_t *d) { // ax, ay, az, temp, gx, gy, gz
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(0x3B);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(MPU_ADDR, (uint8_t)14) != 14) return false;
  for (uint8_t i = 0; i < 7; i++) {
    d[i] = (Wire.read() << 8) | Wire.read();
  }
  return true;
}

bool mpuInit() {
  Wire.beginTransmission(MPU_ADDR);
  if (Wire.endTransmission() != 0) return false; // nessuna IMU sul bus
  mpuWrite(0x6B, 0x00); // sveglia il sensore
  mpuWrite(0x1A, 0x03); // filtro passa-basso ~44 Hz
  mpuWrite(0x1B, 0x10); // giroscopio ±1000 °/s
  mpuWrite(0x1C, 0x00); // accelerometro ±2 g
  delay(100);

  // calibrazione del giroscopio: tenere fermo per ~1 s all'accensione.
  // Se nel frattempo si muove, riprova fino a 4 volte.
  int16_t d[7];
  const int N = 200;
  for (uint8_t attempt = 0; attempt < 4; attempt++) {
    long sum[3] = {0, 0, 0};
    int16_t lo[3] = {32767, 32767, 32767}, hi[3] = {-32768, -32768, -32768};
    for (int i = 0; i < N; i++) {
      if (!mpuRead(d)) return false;
      for (uint8_t k = 0; k < 3; k++) {
        sum[k] += d[4 + k];
        lo[k] = min(lo[k], d[4 + k]);
        hi[k] = max(hi[k], d[4 + k]);
      }
      delay(4);
    }
    gxOff = sum[0] / (float)N;
    gyOff = sum[1] / (float)N;
    gzOff = sum[2] / (float)N;
    bool still = true;
    for (uint8_t k = 0; k < 3; k++) if ((long)hi[k] - lo[k] > 5 * GYRO_LSB) still = false;
    if (still) break;
  }

  // orientamento iniziale dall'accelerometro
  mpuRead(d);
  float r = atan2((float)d[1], (float)d[2]) / 2;
  float p = atan2(-(float)d[0], sqrt((float)d[1] * d[1] + (float)d[2] * d[2])) / 2;
  q0 = cos(r) * cos(p); q1 = sin(r) * cos(p); q2 = cos(r) * sin(p); q3 = -sin(r) * sin(p);
  lastImuMicros = micros();
  return true;
}

void mpuUpdate() {
  int16_t d[7];
  if (!mpuRead(d)) return;
  unsigned long now = micros();
  float dt = (now - lastImuMicros) / 1e6;
  lastImuMicros = now;

  float ax = d[0], ay = d[1], az = d[2];
  float gx = (d[4] - gxOff) / GYRO_LSB; // °/s
  float gy = (d[5] - gyOff) / GYRO_LSB;
  float gz = (d[6] - gzOff) / GYRO_LSB;

  // accelerazione nel piano orizzontale (la gravità resta tutta sull'asse verticale)
  float lx = ((1 - 2 * (q2 * q2 + q3 * q3)) * ax + 2 * (q1 * q2 - q0 * q3) * ay + 2 * (q1 * q3 + q0 * q2) * az);
  float ly = (2 * (q1 * q2 + q0 * q3) * ax + (1 - 2 * (q1 * q1 + q3 * q3)) * ay + 2 * (q2 * q3 - q0 * q1) * az);

  // durante una spinta (max 1,5 s) ci si fida del giroscopio: altrimenti il filtro la
  // scambierebbe per un'inclinazione e falserebbe la frenata
  static float pushFor = 0;
  if (lx * lx + ly * ly > 835.0 * 835.0) pushFor += dt; else pushFor = 0; // 0,5 m/s²
  bool pushing = pushFor > 0 && pushFor < 1.5;

  // da fermo (per mezzo secondo) corregge lo zero del giroscopio: meno deriva dello yaw
  static float stillFor = 0;
  if (fabs(gx) < 1.5 && fabs(gy) < 1.5 && fabs(gz) < 1.5) stillFor += dt; else stillFor = 0;
  if (stillFor > 0.5) {
    float k = GYRO_LSB * dt * 0.5;
    gxOff += gx * k; gyOff += gy * k; gzOff += gz * k;
  }

  gx *= DEG_TO_RAD; gy *= DEG_TO_RAD; gz *= DEG_TO_RAD;

  // filtro di Mahony: il giroscopio ruota, la gravità raddrizza (solo se non ci sono scossoni)
  float n = sqrt(ax * ax + ay * ay + az * az) / 16384.0; // in g
  if (n > 0.85 && n < 1.15) {
    float inv = 1.0 / (n * 16384.0);
    ax *= inv; ay *= inv; az *= inv;
    float vx = 2 * (q1 * q3 - q0 * q2);
    float vy = 2 * (q0 * q1 + q2 * q3);
    float vz = q0 * q0 - q1 * q1 - q2 * q2 + q3 * q3;
    float KP = pushing ? 0.1 : 1.5;
    gx += KP * (ay * vz - az * vy);
    gy += KP * (az * vx - ax * vz);
    gz += KP * (ax * vy - ay * vx);
  }
  float h = dt / 2, a = q0, b = q1, c = q2, e = q3;
  q0 += h * (-b * gx - c * gy - e * gz);
  q1 += h * ( a * gx + c * gz - e * gy);
  q2 += h * ( a * gy - b * gz + e * gx);
  q3 += h * ( a * gz + b * gy - c * gx);
  float inv = 1.0 / sqrt(q0 * q0 + q1 * q1 + q2 * q2 + q3 * q3);
  q0 *= inv; q1 *= inv; q2 *= inv; q3 *= inv;
}

// ------------------------------------------------------------------ HC-SR04
// Eco misurata a interrupt (D3 = INT1): il loop non si ferma e l'IMU resta precisa.
volatile unsigned long echoStart = 0, echoWidth = 0;

void echoISR() {
  if (PIND & _BV(3)) echoStart = micros();
  else if (echoStart) { echoWidth = micros() - echoStart; echoStart = 0; }
}

// Restituisce l'ultima misura e fa partire la successiva.
float readDistanceCm() {
  noInterrupts();
  unsigned long us = echoWidth;
  echoWidth = 0;
  interrupts();
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  if (us == 0 || us > ECHO_TIMEOUT) return -1;
  return us / 58.0; // andata e ritorno a ~343 m/s
}

// ------------------------------------------------------------------ setup / loop
void setup() {
  Serial.begin(115200);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  attachInterrupt(digitalPinToInterrupt(ECHO_PIN), echoISR, CHANGE);
  pinMode(PIR_PIN, INPUT);
  encoderInit();

  Wire.begin();
  Wire.setClock(400000);
#if defined(WIRE_HAS_TIMEOUT)
  Wire.setWireTimeout(3000, true); // evita blocchi se l'IMU si scollega
#endif
  imuOk = mpuInit();

  Serial.print(F("# playbook firmware v6 · imu="));
  Serial.println(imuOk ? F("ok") : F("assente"));
}

void loop() {
  if (imuOk) mpuUpdate();

  unsigned long now = millis();
  if (now - lastSend < PERIOD_MS) return;
  lastSend = now;

  noInterrupts();
  long enc = encPos;
  unsigned int clk = clicks;
  interrupts();
  int btn = digitalRead(ENC_SW_PIN) == LOW;
  float dist = readDistanceCm();
  int pir = digitalRead(PIR_PIN);

  Serial.print(F("enc:"));   Serial.print(enc);
  Serial.print(F(",btn:"));  Serial.print(btn);
  Serial.print(F(",clk:"));  Serial.print(clk);
  Serial.print(F(",dist:")); Serial.print(dist, 1);
  Serial.print(F(",pir:"));  Serial.print(pir);
  if (imuOk) {
    float roll  = atan2(2 * (q0 * q1 + q2 * q3), 1 - 2 * (q1 * q1 + q2 * q2)) * RAD_TO_DEG;
    float pitch = asin(constrain(2 * (q0 * q2 - q3 * q1), -1.0, 1.0)) * RAD_TO_DEG;
    float yaw   = atan2(2 * (q0 * q3 + q1 * q2), 1 - 2 * (q2 * q2 + q3 * q3)) * RAD_TO_DEG;
    Serial.print(F(",roll:"));  Serial.print(roll, 2);
    Serial.print(F(",pitch:")); Serial.print(pitch, 2);
    Serial.print(F(",yaw:"));   Serial.print(yaw, 2);
  }
  Serial.println();
}
