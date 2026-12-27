# Route map design

The plan grew from a list of DSA problems into 889 items over 136 days and 20 sprints: DSA, OOP, operating systems, networks, low-level design and databases, with system design to come. About half are lessons, not problems. The screens now follow that shape.

## The idea

The plan is a metro map. Each subject is a coloured line, each day is a stop, and each sprint is a stretch of the route. A day with two subjects is an interchange.

- **Today:** one large panel in the colour of the current subject, with one item, the timer and the current sprint. The rest of the day sits below as stops.
- **Plan:** the whole route on one map. Picking a stop opens that day. Search and subject buttons find single items.
- **Progress:** one line per subject, then topics, the year and badges.

## Rules

- Colour only means subject. Buttons are ink, and gold means streak or XP. An icon or name always goes with the colour.
- White text sits only on `--fill` colours, which have at least 4.5:1 contrast. The `--mark` colours were checked for colour blindness in light and dark.
- Lessons keep the three stored results (`alone`, `hint`, `stuck`) but ask about understanding, and give reading nudges instead of brute-force ones.
- Work finished before the app counts as done and moves the plan forward. It earns no XP, so XP always means work logged here.
- A day can hold up to 16 items. The app says it can take several real days, and never calls that late.

## Glass

- Cards and navigation are frosted glass over a still glow made of the subject colours. On phones the navigation floats and the page scrolls behind it.
- The main panel is tinted glass. Its tint only ever gets darker, so white text stays readable.
- Forms inside the main panel stay solid, because people read and type there.
- Small text needs 4.5:1 contrast against the worst spot behind it, in both themes.
- People who ask their device for less transparency or more contrast get solid panels.

## Left out

The companies column. It would add about 200 KB to every page load, and no screen needs it.
