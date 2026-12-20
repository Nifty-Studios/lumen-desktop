// Place a district in perspective at a chosen optical distance.
struct Plane : Group {
  Plane(float k)
      : Group({631 * (1 - k), 470 * (1 - k), 2400 * (1 - k)}, {}, k) {}
};
void district() {
  {
    Plane g(8);
    panel({-500, -500, 0}, {1800, -500, 0}, {1800, 490, 0}, {-500, 490, 0},
          0x99c0c8, cloud);
    panel({-500, 434, 2}, {1800, 434, 2}, {1800, 900, 2}, {-500, 900, 2},
          0x466575, water);
  }
  for (int j = 0; j < 3; j++) {
    Plane g(5.8f - 1.48f * j);
    for (int i = -5; i < 31; i++) {
      float x = i * 43 + rand01() * 9, w = 34 + rand01() * 28,
            h = 32 + rand01() * (114 - 34 * j), y = 409 + j * 17;
      Group house({x, y, rand01() * 100}, yaw(.2f + rand01() * .54f));
      Color stone = i % 3 == 0 ? 0x815649 : i % 3 == 1 ? 0x515264 : 0xa37b60;
      box({0, -h * .5f, 0}, {w, h, w}, stone, brick);
      box({0, -h, 0}, {w + 4, 4, w + 4}, iron);
      if (i % 5 == 0)
        ball({0, -h, 0}, {w * .5f, w * .63f, w * .5f}, teal, metal);
      else
        rod({0, -h - 22, 0}, {0, -h, 0}, w * .68f, 0x364252, matte, .35f, 4);
      rod({-7, -h - 35, 3}, {-7, -h, 3}, 4, bronze, matte, .8f, 6);
      rod({-7, -h - 36, 3}, {-7, -h - 32, 3}, 5, iron);
    }
    box({475, 422.f + 17 * j, 165}, {1550, 40, 4}, 0x56414a);
  }
  {
    Plane g(2.57f);
    for (int i = -4; i < 26; i++) {
      float x = 51.f * i;
      box({x, 451, 0}, {50, 48, 46}, i % 2 ? wood : bronze, brick);
      box({x, 427, 0}, {52, 4, 51}, iron);
      rod({x + 20, 418, 24}, {x + 20, 482, 24}, 2, bronze);
      ball({x + 20, 418, 24}, {3, 4, 3}, cream, shine, {}, 6);
    }
    box({485, 479, 23}, {1490, 6, 16}, iron);
  }
  {
    Plane g(2.46f);
    {
      int j = 1;
      Group tower({j ? 729.f : 263.f, j ? 299.f : 334.f, 0}, yaw(-.36f),
                  j ? 1 : .68f);
      box({0, 97, 0}, {63, 157, 63}, 0x936844, brick);
      box({0, 0, 0}, {68, 68, 68}, 0x71452e);
      for (int i = -1; i <= 1; i += 2) {
        box({0, 34.f * i, 0}, {79, 7, 79}, gold, metal);
        for (int k = -1; k <= 1; k += 2) {
          V a = {32.f * i, 0, 32.f * k};
          rod(a + V{0, -39, 0}, a + V{0, 164, 0}, 4, brass);
          rod(a + V{0, -72, 0}, a - V{0, 37, 0}, 6, teal, metal, .03f);
        }
      }
      rod({0, -110, 0}, {0, -37, 0}, 47, teal, metal, .08f, 8);
      rod({0, -131, 0}, {0, -78, 0}, 2, brass);
      for (int k = -1; k <= 0; k++) {
        Group dial({}, yaw(k * pi / 2));
        rod({0, 0, 34}, {0, 0, 37}, 25, 0xffd996, shine, 1, 28);
        ring({0, 0, 38}, 26, 2, brass);
        for (int i = 0; i < 12; i++) {
          float a = i * pi / 6;
          rod({18 * cosf(a), 18 * sinf(a), 39},
              {23 * cosf(a), 23 * sinf(a), 39}, 1.1f, ink);
        }
      }
    }
  }
  {
    Plane g(1.95f);
    box({490, 404, 0}, {1520, 20, 66}, iron, metal);
    for (int i = -2; i < 10; i++) {
      float x = i * 142;
      box({x, 444, 0}, {23, 76, 52}, 0x714732, brick);
      for (int j = 0; j < 14; j++) {
        auto arc = [&](int k) {
          float a = k * pi / 14;
          return V{x + 71 - 71 * cosf(a), 466 - 48 * sinf(a), 29};
        };
        rod(arc(j), arc(j + 1), 5, bronze);
        rod(arc(j), {arc(j).x, 409, 29}, 2, iron);
      }
      rod({x, 354, 35}, {x, 398, 35}, 2, iron);
      ball({x, 354, 35}, {4, 6, 4}, cream, shine, {}, 8);
    }
    rod({-400, 396, 35}, {1280, 396, 35}, 2, brass);
  }
}
void traffic(float t, float wind, float rain, float snow, float hour) {
  {
    Plane g(2.46f);
    Group tower({729, 299, 0}, yaw(-.36f));
    for (int k = -1; k <= 0; k++) {
      Group dial({}, yaw(k * pi / 2));
      for (int i = 0; i < 2; i++) {
        float a = tau * hour / (i ? 12 : 1);
        rod({0, 0, 40}, {(i ? 12 : 17) * sinf(a), -(i ? 12 : 17) * cosf(a), 40},
            i ? 1.7f : 1.1f, iron);
      }
    }
  }
  {
    Plane g(3.3f);
    for (int i = 0; i < 43; i++) {
      float u = wrap(t * .13f + i * .618f, 1);
      float size = (6 + u * 17) * (1 - u * u * u);
      V p = {120.f + (i % 4) * 232 + u * (47 + 46 * wind),
             290.f - (i % 3) * 19 - u * 102, 0};
      if (size > .2f)
        ball(p, {size, size * .78f, size}, 0x969395, smoke, {}, 8);
    }
  }
  {
    Plane g(2.22f);
    {
      Group ship({wrap(505 + t * 16, 1520) - 230, 224 + 6 * sinf(t * .47f), 0},
                 yaw(.3f * sinf(t * .31f)).then(roll(.025f * sinf(t * .6f))));
      ball({}, {99, 32, 34}, 0xc79861, linen, {}, 24);
      for (int i = -3; i <= 3; i++) {
        float x = i * 24, r = 34 * root(1 - x * x / 9801);
        ring({x, 0, 0}, r, 1.45f, bronze, yaw(pi / 2), 16);
      }
      for (int i = -1; i <= 1; i += 2) {
        box({-80, i * 22.f, 0}, {34, 21, 3}, red, matte, roll(-i * .42f));
        rod({i * 58.f, 21, 0}, {i * 23.f, 48, 0}, 1.4f, iron);
      }
      rod({-96, 0, 0}, {95, 0, 0}, 3, bronze);
      ball({97, 0, 0}, {6, 9, 9}, gold, metal);
      box({0, 43, 0}, {68, 14, 17}, wood, brick);
      for (int i = 0; i < 7; i++)
        ball({i * 9.f - 27, 43, 9}, {2.5f, 3, 1}, cream, shine, {}, 8);
      for (int i = -2; i <= 2; i++) {
        V a = {i * 24.f, 29.f - i * i, 13}, b = {i * 15.f, 38, 8};
        rod(a, b, .75f, iron);
      }
      for (int j = -1; j <= 1; j += 2)
        rod({j * 7.f, 36, 14}, {j * 7.f, 51, 14}, 1.3f, brass);
      rod({-106, 0, 0}, {-96, 0, 0}, 4, gold);
      rod({-103, 22 * cosf(13 * t), 22 * sinf(13 * t)},
          {-103, -22 * cosf(13 * t), -22 * sinf(13 * t)}, 2, bronze);
    }
    for (int i = 0; i < 9; i++) {
      float x = wrap(t * 36 + 78 * i, 1400) - 140;
      V p = {x, 208 + 17 * sinf(i * 13.f) + 6 * sinf(t * 1.7f + i), 120};
      for (int j = -1; j <= 1; j += 2)
        rod(p, p + V{5.f * j, -3 + 4 * sinf(t * 6 + i), 1}, .96f, iron, matte);
    }
  }
  {
    Plane g(1.95f);
    float x = 1300 - wrap(t * 66 + 572, 1930);
    for (int i = 0; i < 6; i++) {
      Group train({x + 99 * i, 378, 1});
      box({}, {96, 29, 33}, i ? 0x563a2e : teal, brick);
      if (!i) {
        rod({-49, 1, 0}, {6, 1, 0}, 15, teal, metal, 1, 12);
        ball({-49, 2, 12}, {4, 4, 4}, cream, shine, {}, 8);
        for (int j = 0; j < 3; j++) {
          V a = {-34.f + j * 28, 11, 20};
          rod(a, a + V{0, 0, 3}, 9, ink, matte, 1, 12);
          rod(a + V{0, 0, 4}, a + V{8 * cosf(t * 7), 8 * sinf(t * 7), 4}, 1.5f,
              brass);
        }
      }
      box({0, -16, 0}, {98, 5, 36}, iron);
      for (int k = -1; k <= 1; k += 2)
        rod({30.f * k, 12, 11}, {30.f * k, 12, 19}, 7, iron);
    }
    rod({x - 34, 341, 1}, {x - 34, 365, 1}, 6, bronze);
    for (int i = 0; i < 13; i++) {
      float u = wrap(t * .65f + i / 13.f, 1), s = 5 + 8 * sinf(pi * u);
      ball({x - 33 + 99 * u, 337 - 42 * u, 1}, {s, s, s}, 0xc4c2b5, smoke, {},
           8);
    }
  }
  {
    Plane g(1.66f);
    for (int i = 0; i < 3; i++) {
      Group boat({wrap(t * (19 + 6 * i) + 380 * i + 200, 1390) - 170,
                  486.f + i * 26 + 2 * sinf(1.8f * t + i), 0},
                 roll(.038f * sinf(t + i)), .78f + i * .16f);
      ball({}, {52, 11, 17}, iron, matte);
      box({-7, -14, 0}, {52, 18, 19}, 0xbd874b, brick);
      rod({11, -39, 0}, {11, -20, 0}, 5, red);
      for (int j = 0; j < 8; j++)
        box({-54.f - j * 9, -1 + sinf(j + t * 4), 18}, {9, 1, 1}, 0xcdd7d2);
    }
  }
  {
    Plane g(1.26f);
    for (int i = 0; i < 4; i++) {
      float x = wrap(i * 382.f + 178 - t * 105, 1528) - 193;
      rod({x, 499, 0}, {x, 620, 0}, 5, iron);
      ball({x, 498, 0}, {9, 10, 9}, gold, metal);
    }
    rod({-300, 518, 0}, {1460, 518, 0}, 5, bronze);
    rod({-300, 523, 0}, {1460, 523, 0}, 2, brass);
    for (int j = 0; j < 40; j++) {
      float x = wrap(j * 38.2f + 178 - t * 105, 1528) - 193;
      rod({x, 520, 0}, {x, 598, 0}, 1.8f, iron);
    }
  }
  if (rain + snow > 0) {
    Plane g(1.14f);
    for (int i = 0; i < 500; i++) {
      float speed = .65f + rand01() * .8f;
      float y = wrap(rand01() * 600 + t * speed * (snow ? 56 : 452), 600);
      float x = wrap(rand01() * 1200 - t * speed * wind * 63 +
                         (snow ? 12 * sinf(t + i) : 0),
                     1200) -
                80;
      if (snow)
        ball({x, y, 0}, {2, 2, 2}, cream, flake, {}, 4);
      else
        box({x, y, 0}, {1, 18 * speed, 1}, cream, wet, roll(.14f * wind));
    }
  }
  for (int i = 0; i < 10; i++) {
    float u = wrap(.31f * t + i * .1f, 1), r = 1 + 5 * sinf(u * pi);
    ball({274 + 9 * sinf(t + u * 6), 739 - 78 * u, 155}, {r, 7, r}, cream,
         smoke, {}, 6);
  }
}
