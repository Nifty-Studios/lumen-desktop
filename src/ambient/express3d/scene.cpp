// Steam Express. Freestanding C++17, no allocator, no per-frame JS object
// graph. A millimetre in the carriage projects to one design pixel at z=0. Y
// points down and positive Z points towards the lens.
extern "C" float sinf(float), cosf(float);
constexpr float pi = 3.14159265f, tau = 2 * pi;
float root(float a) { return __builtin_sqrtf(a); }
float wrap(float a, float b) { return a - b * __builtin_floorf(a / b); }
float clamp(float v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
struct V {
  float x, y, z;
  V operator+(V b) const { return {x + b.x, y + b.y, z + b.z}; }
  V operator-(V b) const { return {x - b.x, y - b.y, z - b.z}; }
  V operator*(float k) const { return {x * k, y * k, z * k}; }
};
V cross(V a, V b) {
  return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
float len(V p) { return root(p.x * p.x + p.y * p.y + p.z * p.z); }
V unit(V p) { return p * (1 / (.000001f + len(p))); }
V mix(V a, V b, float k) { return a + (b - a) * k; }
struct Basis {
  V x = {1, 0, 0}, y = {0, 1, 0}, z = {0, 0, 1};
  V operator*(V a) const { return x * a.x + y * a.y + z * a.z; }
  Basis then(Basis a) const { return {a * x, a * y, a * z}; }
};
Basis roll(float a) {
  float c = cosf(a), s = sinf(a);
  return {{c, s, 0}, {-s, c, 0}, {0, 0, 1}};
}
Basis yaw(float a) {
  float c = cosf(a), s = sinf(a);
  return {{c, 0, s}, {0, 1, 0}, {-s, 0, c}};
}
Basis axis(V d) {
  V y = unit(d),
    z = unit(cross(__builtin_fabsf(y.x) > .95f ? V{0, 0, 1} : V{1, 0, 0}, y));
  return {cross(y, z), y, z};
}
struct Vertex {
  V p, n;
  unsigned color;
  float u, v;
};
constexpr int capacity = 240000;
Vertex mesh[capacity];
int count;
V origin;
Basis basis;
float scale = 1;
struct Group {
  V o = origin;
  Basis b = basis;
  float s = scale;
  Group(V p, Basis r = {}, float k = 1) {
    origin = o + b * (p * s);
    basis = r.then(b);
    scale *= k;
  }
  ~Group() {
    origin = o;
    basis = b;
    scale = s;
  }
};
using Color = unsigned;
constexpr Color gold = 0xbb7836, brass = 0xeab966, bronze = 0x78412b,
                iron = 0x28232a, wood = 0x562a23, teal = 0x174541,
                ink = 0x211b23, cream = 0xffe6ba, red = 0x802837;
enum Surface {
  matte,
  metal,
  velvet,
  light,
  brick,
  floral,
  paper,
  leather,
  cloud,
  water,
  smoke,
  glass,
  oak,
  shine,
  wet,
  flake,
  linen,
  pleats,
  printBack
};
Vertex vertex(V p, V n, Color c, int m, float u = 0, float v = 0) {
  return {origin + basis * (p * scale), basis * n, c | (unsigned(m) << 24), u,
          v};
}
void tri(Vertex a, Vertex b, Vertex c) {
  if (count > capacity - 3)
    __builtin_trap();
  {
    mesh[count++] = a;
    mesh[count++] = b;
    mesh[count++] = c;
  }
}
void quad(Vertex a, Vertex b, Vertex c, Vertex d) {
  tri(a, b, c);
  tri(c, d, a);
}
void panel(V a, V b, V c, V d, Color col, int mat, float u = 0, float v = 1) {
  V n = unit(cross(b - a, d - a));
  quad(vertex(a, n, col, mat, u, 0), vertex(b, n, col, mat, v, 0),
       vertex(c, n, col, mat, v, 1), vertex(d, n, col, mat, u, 1));
}
void box(V p, V size, Color col, int mat = matte, Basis r = {}) {
  V a = r.x * (size.x * .5f), b = r.y * (size.y * .5f),
    c = r.z * (size.z * .5f);
  auto side = [&](V x, V y, V z) {
    panel(p + z - x - y, p + z + x - y, p + z + x + y, p + z - x + y, col, mat);
  };
  side(a, b, c);
  side(c, b, a * (-1));
  side(a, c, b * (-1));
  side(c, a, b);
  side(b, c, a);
  side(b, a, c * (-1));
}
void lathe(V p, V size, Color col, int mat, Basis r, int sides, int rings,
           float taper = -1) {
  Vertex old[41], row[41];
  for (int j = 0; j <= rings; j++) {
    float v = float(j) / rings, t = pi * (v - .5f);
    bool round = taper < 0;
    float y = round ? sinf(t) : 2 * v - 1,
          k = round ? cosf(t) : taper + (1 - taper) * v;
    for (int i = 0; i <= sides; i++) {
      float u = float(i) / sides, x = cosf(tau * u), z = sinf(tau * u);
      V n = unit({x * (round ? k : 1) / size.x,
                  (round ? y : (taper - 1) * .5f) / size.y,
                  z * (round ? k : 1) / size.z});
      row[i] = vertex(p + r * V{x * k * size.x, y * size.y, z * k * size.z},
                      r * n, col, mat, u, v);
      if (i && j)
        quad(old[i - 1], old[i], row[i], row[i - 1]);
      if (i && !j && !round) {
        for (float h = -1; h < 2; h += 2) {
          float l = h < 0 ? taper : 1;
          auto cap = [&](float a, float b) {
            return vertex(p + r * V{a * size.x * l, h * size.y, b * size.z * l},
                          r.y * h, col, mat, a * .5f + .5f, b * .5f + .5f);
          };
          tri(cap(0, 0), cap(x, z),
              cap(cosf(tau * (i - 1) / sides), sinf(tau * (i - 1) / sides)));
        }
      }
    }
    for (int i = 0; i <= sides; i++)
      old[i] = row[i];
  }
}
void ball(V p, V rad, Color c, int m = matte, Basis r = {}, int n = 12) {
  lathe(p, rad, c, m, r, n, n / 2);
}
void rod(V a, V b, float radius, Color c, int m = metal, float taper = 1,
         int n = 8) {
  lathe((a + b) * .5f, {radius, len(b - a) * .5f, radius}, c, m, axis(b - a), n,
        1, taper);
}
void ring(V p, float radius, float w, Color c, Basis r = {}, int n = 24) {
  V a = p + r.x * radius;
  for (int i = 1; i <= n; i++) {
    float t = tau * i / n;
    V b = p + (r.x * cosf(t) + r.y * sinf(t)) * radius;
    rod(a, b, w, c, metal, 1, 5);
    a = b;
  }
}
unsigned seed;
float rand01() {
  seed = 1664525 * seed + 1013904223;
  return (seed >> 8) / 16777216.f;
}
void gear(V p, int teeth, float radius, float angle) {
  Group g(p, roll(angle));
  ring({}, radius * .84f, radius * .11f, gold);
  for (int i = 0; i < teeth; i++) {
    float a = tau * i / teeth;
    box({radius * cosf(a), radius * sinf(a), 0},
        {radius * .22f, radius * 2.8f / teeth, 9}, brass, metal, roll(a));
  }
  for (int i = 0; i < 6; i++) {
    float a = tau * i / 6;
    rod({}, {radius * .84f * cosf(a), radius * .84f * sinf(a), 0},
        radius * .067f, gold);
  }
  rod({0, 0, -9}, {0, 0, 10}, radius * .21f, bronze);
  ball({0, 0, 11}, {6, 6, 3}, brass, metal);
}
#include "carriage.hpp"
#include "city.hpp"
#include "passenger.hpp"
#define EXPORT(n) extern "C" __attribute__((export_name(#n)))
int background;
EXPORT(exterior) int exterior() { return background; }
EXPORT(buffer) Vertex *buffer() { return mesh; }
EXPORT(stationary) int stationary() {
  count = 0;
  seed = 778;
  carriage();
  district();
  return count;
}
EXPORT(animate)
int animate(float t, float lap, float reach, float hat, float mess, float tilt,
            float shake, float cover, float page, float lips, float edition,
            float wind, float rain, float snow, float hour) {
  count = 0;
  seed = 77;
  traffic(t, wind, rain, snow, hour);
  for (int i = 0; i < 3; i++) {
    V p = {125.f + i * 147, 49.f, -10};
    float angle =
        3.77f + i * .78f + .11f * sinf(2 * t + i) + .025f * sinf(17 * t);
    rod(p, p + V{24 * cosf(angle), 24 * sinf(angle), 0}, 1.7f, red);
    ball(p, {4, 4, 2}, gold, metal, {}, 8);
  }
  gear({1174, 295, -59}, 22, 54, t * .22f);
  gear({1101, 255, -59}, 12, 29, -t * .22f * 22 / 12 + .11f);
  background = count;
  passenger(t, lap, reach, hat, mess, tilt, shake, cover, page, lips, edition);
  return count;
}
