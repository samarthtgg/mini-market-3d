# Mini Market 3D

A 3D supermarket simulator concept focused on building a detailed, explorable store before layering in gameplay systems.

## Project goals

- Build a medium-sized modern supermarket with clearly organized departments and realistic store fixtures.
- Support both first-person and third-person play, with an in-game camera-switch control.
- Design for mobile-friendly controls, including an on-screen joystick and interaction button.
- Add inventory and money displays, plus pause and settings menus.

## Planned store layout

```text
┌──────────────────────────────────────┐
│             STORAGE ROOM             │
├───────────────┬──────────────────────┤
│   OFFICE      │   REFRIGERATORS      │
├───────────────┴──────────────────────┤
│                                      │
│  FRUITS       GROCERY AISLES         │
│  VEGETABLES   ┌─────┐ ┌─────┐        │
│               │     │ │     │        │
│               └─────┘ └─────┘        │
│                                      │
│  BAKERY       DRINKS & SNACKS        │
│                                      │
├──────────────────────────────────────┤
│   CHECKOUT 1    CHECKOUT 2    EXIT   │
└──────────────────────────────────────┘
                 ENTRANCE
```

## Departments and details

- **Produce:** display tables, baskets, price labels, and a varied selection of fruit and vegetables.
- **Grocery aisles:** organized shelving for packaged food, grains, flour, spices, and snacks.
- **Refrigeration:** glass-door coolers for milk, juice, cold drinks, and frozen products.
- **Bakery:** bread shelving, cake displays, and a service counter.
- **Checkout:** two counters with scanners, registers, conveyor belts, and shopping bags.
- **Back of house:** a storage room for racks, boxes, delivery supplies, and restocking, plus a manager's office.

Visual details include a glass automatic entrance, tiled floor, ceiling lights, legible shelf labels and signs, carts and baskets, security cameras, clocks, promotional posters, shadows, and reflections.

## Suggested build order

1. Supermarket building and floor.
2. Walls, doors, windows, and ceiling.
3. Shelves and product displays.
4. Checkout counters and back-of-house rooms.
5. Lighting and decoration.
6. Player movement and first-/third-person camera modes.
7. Customers and supermarket systems.

## Open design decision

The original brief leaves the regional art direction open: a modern Indian supermarket with locally familiar products and signs, or an international supermarket style. Decide this before finalizing product labels, signage, and art references.

## Project status

Concept and environment brief only. Engine, platform implementation, and asset pipeline have not yet been selected.

See [`docs/supermarket-design.md`](docs/supermarket-design.md) for the expanded environment brief.
