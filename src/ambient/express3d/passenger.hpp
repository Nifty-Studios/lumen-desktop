// The Blender model is uploaded once. These transforms drive both the WebGL
// renderer and the editable Blender take, in the same order as traveller.py.
struct Transform {
  V x, y, z, p;
};
Transform rig[10];
extern "C" __attribute__((export_name("rig"))) Transform *transforms() {
  return rig;
}
void part(int i, float stretch = 1) {
  rig[i] = {basis.x * scale, basis.y * (stretch * scale), basis.z * scale,
            origin};
}
constexpr Color skin = 0xb96844, hair = 0x42211b, curl = 0x693525;
int leaves;
extern "C" __attribute__((export_name("press"))) int press() { return leaves; }
void head(float t, float mess, float tilt, float fix, float shake) {
  Group neck(
      {1028, 451, 4},
      roll(-.32f + .018f * sinf(t * 1.6f)).then(yaw(-.137f + .19f * shake)));
  Group skull({-2, -65, 0});
  part(0);
  for (int k = 0; k < 7; k++) {
    auto strand = [&](float u) {
      float phase = u * (7 + 8 * mess) + k;
      float x = -27 + k * 6 - mess * (9 + 3 * sinf(t * 4 + k)) * u +
                6 * sinf(phase) + shake * 6 * u;
      return V{x, -36 + u * (k % 2 ? 49 + 63 * mess : 34 + 42 * mess),
               44 + k * 2 + 4 * cosf(phase)};
    };
    for (int i = 0; i < 19; i++)
      rod(strand(i / 19.f), strand((i + 1) / 19.f), 1 + 3 * (1 - i / 19.f),
          k % 2 ? hair : curl, velvet, 1.04f, 6);
  }
  // Straw brim, velvet ribbon and a spray of fabric flowers.
  Group hat({0, -54, 0},
            roll(.405f + .115f * tilt - .04f * fix - .034f * shake));
  part(1);
}
void arm(V shoulder, V wrist, V target, bool near) {
  V d = wrist - shoulder;
  float l = len(d), a = (l * l + 145 * 145 - 141 * 141) / (2 * l);
  V elbow = shoulder + unit(d) * a +
            unit({d.y, -d.x, 0}) * root(__builtin_fmaxf(0, 145 * 145 - a * a));
  if (!near)
    elbow.z = -102;
  else
    elbow.z += 35;
  int slot = near ? 4 : 7;
  {
    Group sleeve(shoulder, axis(elbow - shoulder));
    part(slot, len(elbow - shoulder) / 145);
  }
  {
    Group glove(elbow, axis(wrist - elbow));
    part(slot + 1, len(wrist - elbow) / 145);
  }
  {
    V along = unit(target - wrist);
    V side = unit(cross(along, {0, 0, 1}));
    Basis fingers = {side, along, cross(side, along)};
    if (near) {
      fingers.x = fingers.x * (-1);
      fingers.z = fingers.z * (-1);
    }
    Group palm(wrist, fingers);
    part(slot + 2);
  }
}
void passenger(float t, float lap, float reach, float fix, float mess,
               float tilt, float shake, float cover, float page, float lips,
               float edition) {
  float breath = sinf(1.6f * t) + .18f * sinf(3.2f * t);
  float lift = reach + lips;
  float dy = -3 * breath + 5 * cover, dx = -2 * breath - 7 * cover;
  rod({1029 + dx, 426 + dy, 0}, {1033 + dx, 498 + dy, 0}, 28, skin, matte, 1,
      18);
  {
    Group h({dx, dy, 0});
    head(t, mess, tilt, fix, shake);
    part(2);
  }
  part(3);
  rod({1053, 631, 0}, {1057, 666, 0}, 85, red, velvet, .99f, 24);
  rod({1053, 647, 0}, {1056, 655, 0}, 86, gold, metal, 1, 24);
  // Two leaves pivot on a shared spine. The free leaf curls along its width.

  V spine = {804 + lap * 24, 568 + dy + lap * 109, 126 + lap * 68};
  Basis book = yaw(-.36f).then(roll(-.28f + .49f * lap + .011f * sinf(t * 2)));
  auto point = [&](float u, float v, float flip) {
    float a =
        .22f + flip * 2.70f + .46f * sinf(pi * flip) * (1 - u) + .055f * u;
    return spine + book * V{u * 116 * cosf(a), v * 185 - 98, u * 116 * sinf(a)};
  };
  leaves = count;
  for (int leaf = 0; leaf < 3; leaf++) {
    if (leaf == 2 && (page < .003f || page > .997f))
      continue;
    float phase = leaf == 2 ? page : float(leaf);
    for (int i = 0; i < 24; i++) {
      float a = i / 24.f, b = (i + 1) / 24.f;
      panel(point(a, 0, phase), point(b, 0, phase), point(b, 1, phase),
            point(a, 1, phase), (int(edition) + leaf) % 2 ? 0xe1c69c : 0xffe6bc,
            leaf == 1 ? printBack : paper, leaf == 1 ? 1 - a : a,
            leaf == 1 ? 1 - b : b);
    }
  }
  V far = point(1, .72f, 1);
  arm({1030 + dx, 524 + dy, -76}, far + V{-13, 21, -20}, far + V{21, 4, 27},
      false);
  V grip = point(.96f, .74f, 0) + V{18, 31, 8};
  // Follow the turning edge until the wrist reaches the spine, then let it
  // fall.
  float pinch = clamp(page * 6) * clamp((.72f - page) * 3);
  grip = mix(grip, point(.91f, .74f, page) + V{26, 30, 24}, pinch);
  V temple = {1010 + dx + 45 * (1 - mess) - 29 * fix,
              452 + dy - 26 * (1 - mess) - 40 * fix, 85};
  V wrist = grip * (1 - lift) +
            mix(temple, {952 + dx - 4 * shake, 444 + dy, 90}, cover) * reach +
            V{929 + dx, 491 + dy, 90} * lips;
  wrist.x -= 50 * sinf(lift * pi);
  V target =
      mix(grip + V{-44, -45, -6}, wrist + V{6 - 10 * cover, -65, -9}, lift);
  arm({1050 + dx, 524 + dy, 79}, wrist, target, true);
}
