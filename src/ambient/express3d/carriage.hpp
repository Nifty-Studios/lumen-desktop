// Separate rails leave an open aperture onto the river.
void carriage() {
  box({510, -20, -120}, {1570, 290, 38}, wood, oak);
  box({510, 834, -120}, {1570, 556, 38}, wood, oak);
  for (int side = 0; side < 2; side++) {
    float x = side ? 1160 : -145;
    box({x, 355, -120}, {346, 490, 38}, wood, oak);
    for (int i = -3; i <= 3; i++)
      box({x + i * 48, 365, -98}, {3, 460, 7}, bronze, metal);
  }
  for (int i = 0; i < 4; i++) {
    float w = i == 0 ? 26 : i == 1 ? 20 : i == 2 ? 14 : 6;
    Color c = i == 0 ? ink : i == 1 ? bronze : i == 2 ? gold : brass;
    float z = -98 + 6 * i;
    for (int j = 0; j < 2; j++) {
      float x = j ? 987 : 27, y = j ? 556 : 125;
      rod({x, 171, z}, {x, 510, z}, w, c);
      rod({73, y, z}, {941, y, z}, w, c);
      for (int h = 0; h < 2; h++) {
        V center = {j ? 941.f : 73.f, h ? 510.f : 171.f, z};
        auto edge = [&](float a) {
          return center +
                 V{(j ? 46 : -46) * cosf(a), (h ? 46 : -46) * sinf(a), 0};
        };
        for (int k = 0; k < 9; k++)
          rod(edge(pi * k / 18), edge(pi * (k + 1) / 18), w + .5f, c);
      }
    }
  }
  for (int i = 0; i < 32; i++) {
    ball({64.f + i * 29, 96, -80}, {4, 4, 3}, gold, metal, {}, 6);
    ball({64.f + i * 29, 584, -80}, {4, 4, 3}, gold, metal, {}, 6);
  }
  for (int i = 0; i < 3; i++) {
    float y = 7 + 25 * i;
    rod({-76, y, -60}, {1320, y, -60}, 10 + i, i == 1 ? bronze : gold);
    for (int j = 0; j < 7; j++)
      rod({182.f * j, y, -60}, {15.f + 182 * j, y, -60}, 14 + i, brass);
  }
  box({518, 71, -73}, {1240, 18, 22}, iron, metal);
  for (int i = 0; i < 4; i++) {
    float x = 1005 + 78 * i;
    rod({x, -95, -80}, {x, 660, -80}, i == 0 ? 7 : 12, gold);
    for (int j = 0; j < 4; j++)
      rod({x, 29.f + 152 * j, -80}, {x, 49.f + 152 * j, -80}, 15, bronze);
  }
  // Gilded pressure gauges and enamel faces.
  for (int i = 0; i < 3; i++) {
    V p = {125.f + i * 147, 49.f, -21};
    rod(p - V{0, 0, 46}, p, 43, bronze, metal, 1, 32);
    rod(p, p + V{0, 0, 6}, 38, brass, metal, 1, 32);
    rod(p, p + V{0, 0, 8}, 33, cream, matte, 1, 28);
    for (int j = 0; j < 19; j++) {
      float a = 2.3f + j * .27f;
      V d = {cosf(a), sinf(a), 0};
      rod(p + d * 24 + V{0, 0, 9}, p + d * 30 + V{0, 0, 9}, 1, iron);
    }
    rod(p + V{0, 0, 9}, p + V{0, 0, 10}, 2, gold);
  }
  // Lamp cage.
  V lamp = {1046, 177, -13};
  rod(lamp - V{0, 80, 0}, lamp + V{0, 49, 0}, 32, bronze);
  ball(lamp, {34, 48, 34}, 0xffdc85, light, {}, 20);
  for (int i = 0; i < 8; i++) {
    V off = {34 * cosf(i * pi / 4), 0, 34 * sinf(i * pi / 4)};
    rod(lamp + off - V{0, 40, 0}, lamp + off + V{0, 40, 0}, 2, gold);
  }
  for (int j = -1; j <= 1; j += 2) {
    rod(lamp + V{0, 38.f * j, 0}, lamp + V{0, 46.f * j, 0}, 43, brass);
    ball(lamp + V{0, 49.f * j, 0}, {34, 16, 34}, bronze, metal);
  }
  // Bottle green buttoned leather. Raised rolls tuck behind the passenger.
  box({647, 778, -38}, {1470, 377, 92}, teal, leather);
  rod({-100, 620, -12}, {1350, 620, -12}, 38, teal, leather, 1, 24);
  rod({-100, 584, -10}, {1350, 584, -10}, 5, brass);
  for (int j = 0; j < 4; j++)
    for (int i = 0; i < 15; i++) {
      float x = i * 99 - (j % 2) * 49;
      ball({x, 669.f + j * 71, 14}, {6, 6, 4}, gold, metal, {}, 6);
    }
  ball({1000, 981, -27}, {445, 79, 94}, teal, leather, {}, 26);
  // Valise, brass catches and handle.
  {
    Group bag({580, 747, 33}, roll(.05f));
    box({}, {205, 135, 76}, 0x87442b, oak);
    rod({-102, -62, 0}, {102, -62, 0}, 40, 0x693221, matte, 1, 16);
    for (int i = -1; i <= 1; i += 2) {
      box({i * 68.f, 0, 41}, {16, 146, 7}, 0x401c19);
      box({i * 68.f, -20, 48}, {28, 32, 8}, gold, metal);
      box({i * 68.f, -20, 54}, {15, 19, 4}, bronze, metal);
      rod({i * 34.f, -113, 0}, {i * 34.f, -94, 0}, 6, bronze);
    }
    rod({-34, -113, 0}, {34, -113, 0}, 7, wood, matte);
    box({0, -19, 43}, {44, 25, 4}, brass, metal);
  }
  // A writing table, stacked books, porcelain, ink and a pocket watch.
  box({200, 876, 210}, {774, 98, 302}, wood, oak);
  box({200, 844, 364}, {774, 9, 10}, gold, metal);
  for (int i = 0; i < 3; i++) {
    Group book({77, 811.f - 37 * i, 174}, yaw(.12f * i - .21f));
    box({}, {201, 32, 130}, 0xd3ad77);
    for (int j = -1; j <= 1; j += 2)
      box({0, 16.f * j, 0}, {209, 5, 140}, i == 1 ? red : teal);
    rod({-101, 0, 67}, {101, 0, 67}, 18, i == 1 ? red : teal, matte);
    for (int j = 0; j < 5; j++)
      rod({-83.f + j * 41, 0, 67}, {-78.f + j * 41, 0, 67}, 19, gold);
  }
  V cup = {273, 781, 152};
  ball(cup + V{0, 39, 0}, {75, 8, 66}, cream);
  rod(cup - V{0, 35, 0}, cup + V{0, 35, 0}, 35, cream, matte, 1.36f, 28);
  rod(cup - V{0, 31, 0}, cup - V{0, 36, 0}, 46, gold, metal, 1, 28);
  rod(cup - V{0, 36, 0}, cup - V{0, 37, 0}, 42, 0x331710, matte, 1, 28);
  ring(cup + V{46, 0, 0}, 21, 5, cream);
  ball({469, 797, 124}, {36, 30, 32}, 0x142031, metal);
  rod({469, 754, 124}, {469, 778, 124}, 17, brass);
  rod({462, 769, 125}, {411, 653, 125}, 3, ink);
  ball({413, 651, 125}, {12, 49, 3}, 0xb18958, matte, roll(-.43f));
  V watch = {381, 795, 231};
  rod(watch, watch + V{0, 0, 8}, 34, gold, metal, 1, 28);
  rod(watch, watch + V{0, 0, 9}, 29, cream, matte, 1, 28);
  ring(watch - V{0, 42, 0}, 9, 2, brass);
  for (int j = 0; j < 12; j++)
    ball(watch + V{24 * cosf(j * pi / 6), 24 * sinf(j * pi / 6), 11}, {2, 2, 1},
         bronze, metal, {}, 6);
  rod(watch + V{0, 0, 11}, watch + V{-10, -19, 11}, 2, iron);
  rod(watch + V{0, 0, 11}, watch + V{13, -3, 11}, 2, iron);
}
