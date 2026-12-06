# Supermarket Environment Design Brief

## Vision

Create a medium-sized, modern supermarket as the foundation for a 3D store-simulation game. The environment should be organized, readable, and detailed enough to support exploration and future retail gameplay. Build the store environment before implementing gameplay systems.

## Floor plan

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

## Areas

### Produce

Use display tables and baskets with price labels. Stock the displays with apples, bananas, tomatoes, and other produce.

### Main grocery aisles

Create multiple organized shelves with packaged food, rice, flour, spices, and snacks. Keep aisle circulation clear and product labels readable.

### Refrigeration

Place glass-door refrigerators along the back section, stocked with milk, juice, cold drinks, and frozen products.

### Bakery

Include bread shelves, cakes, display cabinets, and a bakery counter.

### Checkout area

Provide two billing counters with barcode scanners, cash registers, conveyor belts, and shopping bags. Keep the exit adjacent to the checkouts and orient the main circulation toward the entrance.

### Storage room

Include cardboard boxes, inventory racks, delivery supplies, and a restocking area.

### Manager office

Include a desk, computer, chair, and inventory monitor in a business-management workspace.

## Shared visual details

- Large glass entrance with automatic sliding doors.
- White tiled floor and modern ceiling lights.
- Colorful packaging, shelf labels, store signs, and promotional posters.
- Shopping carts and hand baskets.
- Security cameras and wall clocks.
- Realistic shadows and reflective surfaces.

## Mobile gameplay interface (planned)

- On-screen joystick.
- Interaction button.
- Camera-switch button for first-person and third-person views.
- Inventory and money display.
- Pause and settings menus.

## Environment-first build sequence

1. Supermarket shell and floor.
2. Walls, doors, windows, and ceiling.
3. Shelves and product displays.
4. Checkout counters and storage room.
5. Lighting and decoration.
6. Player movement and both camera modes.
7. Customers and supermarket systems.

## Decision pending

Choose the regional art direction before producing final products, labels, and signs:

- **Modern Indian supermarket:** use products, packaging, and signage familiar to shoppers in India.
- **International supermarket:** use a broadly global retail style.

The brief does not select either option. Keep implementation decisions, game engine, and asset sourcing open until the project owner confirms the direction.
