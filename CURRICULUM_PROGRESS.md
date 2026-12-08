# MATH QUEST — Curriculum Progress

## Scope and official source

This file tracks the **normal Israeli Grade 7 mathematics program** for 2026–27, not the separate עמ״ט/עמ״ט-טק program.

- Official index supplied by the project: `plan&prisa.pdf`
- Official Grade 7 plan followed by the index: [`plan_7.pdf`](https://meyda.education.gov.il/files/Pop/0files/matmatika/Chativat-Beynayim/tashpaz/plan_7.pdf)
- Official Grade 7 teaching distribution followed by the index: [`prisa_7.pdf`](https://meyda.education.gov.il/files/Pop/0files/matmatika/Chativat-Beynayim/tashpaz/prisa_7.pdf)
- Extracted and checked on 2026-12-07.
- The PDF states that teaching must follow the published distribution and recommends integrated questions throughout the year.

## Official Grade 7 sequence extracted from the PDF

The official plan is distributed by teaching period. The playable stages below preserve that sequence and attach each stage only to units explicitly present in the plan/distribution.

| Official period | Official plan hours | Explicit mathematics content |
|---|---:|---|
| September | 10 | Coordinate system in the first quadrant; introduction to negative numbers. |
| October | 20 | Negative numbers and opposite numbers; addition/subtraction of directed numbers; extending the coordinate system; angle notation/comparison and complementary/supplementary angles. |
| November | 22 | Extending the coordinate system; multiplication/division of directed numbers; triangle angles; congruent plane shapes and transformations; first polygon area/perimeter and cube/cuboid work. |
| December | 15 | Natural exponents and positive square roots; variables and algebraic expressions; equality of algebraic expressions. |
| January | 21 | Algebraic expressions and identities; like terms and the distributive law; polygon areas; cube and cuboid, including net, surface area, and volume. |
| February | 20 | Collecting, representing, and reading data/frequencies; continuation of algebraic expressions; relative frequency with and without percentages; probability in a relative-frequency context. |
| March | 18 | Continuation of algebraic expressions; equations and first-degree solutions; Pythagoras. |
| April–June | 31 | Equations in contexts; reading point graphs; perimeter; triangular prism; end-of-year review. |

## Implemented playable progression

The catalog in `src/shared/game.ts` now has eight period-based stages and 48 levels, retaining the stable `w1-l1` IDs and existing unlock, stars, points, and XP mechanics. The Ministry prescribes the sequence and hour distribution, not the game's level count or question count.

- [DONE] September: first-quadrant coordinates and introduction to negative numbers.
- [DONE] October: opposite numbers, directed addition/subtraction, coordinate extension, and complementary/supplementary angles.
- [DONE] November: directed multiplication/division, triangle angles, congruence/transformations, and introductory areas/solids.
- [DONE] December: natural powers, positive square roots, variables, expressions, and equality.
- [DONE] January: like terms, distributive law, polygon area, cubes/cuboids, surface area, and volume.
- [DONE] February: data/frequency, continued algebra, relative frequency, and probability in that context.
- [DONE] March: continued expressions, equations, and Pythagoras.
- [DONE] April–June: equations in context, point graphs, perimeter, triangular prisms, and integrated review.

## Question-bank coverage

- [DONE] Coordinate points/quadrants, directed numbers, angle relationships, transformations, powers/positive roots, algebra, areas, solids, data/frequency, relative frequency/probability, equations, and Pythagorean templates are assigned to their matching level topics.
- [DONE] Standalone fractions, broad percentage strands, and mean/median/mode statistics are excluded from normal Grade 7 level selection; fractional notation remains where useful for relative frequency.
- [DONE] Tests assert the 48 unique levels, period/hour sequence, required topic presence, question generation, migration, and Arabic/English copy coverage.
- [DONE] Version 6 migration clears level progress, attempts, match history, reward events, and game totals/XP while preserving user accounts and settings, as explicitly authorized.
- [DONE] Removed boss/combat framing; sequential progression and completion rewards remain.

## Verification status

Curriculum migration and focused coverage tests pass. The production build succeeds. The full suite must be run on its own after the build (running both concurrently can race while the build refreshes `public/`).
