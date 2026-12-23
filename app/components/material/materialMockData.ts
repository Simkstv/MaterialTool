import type { Material } from './materialConfig'

function createMaterial(
  id: number,
  name: string,
  overrides: Partial<Material> = {},
): Material {
  return {
    id,
    name,
    quantity: 1,
    category: 'zelt',
    location: 'Materialkeller / vorne',
    status: 'Im Lager',
    ...overrides,
  }
}

// TODO(backend): Platzhalter-Materialliste später über Material-API laden
export const exampleMaterials: Material[] = [
  createMaterial(1, 'Kothe 1', {
    subCategory: 'Zelte',
    icon: 'Kothe',
    isContainer: true,
    nextBooking: {
      actionName: 'Pfingstlager',
      dateRange: '14.–17. Mai',
    },
    children: [
      createMaterial(10, 'Kiste Kothe 1', {
        belongsTo: 'Kothe 1',
        subCategory: 'Zelte / Kiste',
        icon: 'Kiste',
        isContainer: true,
        nextBooking: {
          actionName: 'Pfingstlager',
          dateRange: '14.–17. Mai',
        },
        children: [
          ...Array.from({ length: 4 }, (_, index) =>
            createMaterial(101 + index, 'Kothenblatt', {
              belongsTo: 'Kothe 1',
              subCategory: 'Zelte / Material',
              icon: 'Kothenblatt',
              status: index === 1 ? 'Defekt' : 'Im Lager',
              nextBooking: index === 1
                ? undefined
                : {
                    actionName: 'Pfingstlager',
                    dateRange: '14.–17. Mai',
                  },
            }),
          ),
          createMaterial(107, 'Heringe', {
            belongsTo: 'Kothe 1',
            subCategory: 'Zelte / Material',
            icon: 'Heringe',
            quantity: 8,
            nextBooking: {
              actionName: 'Pfingstlager',
              dateRange: '14.–17. Mai',
            },
          }),
        ],
      }),
      createMaterial(105, 'Seil', {
        belongsTo: 'Kothe 1',
        subCategory: 'Zelte / Material',
        icon: 'Seil',
        quantity: 2,
      }),
      createMaterial(2, 'Stangen Kothe 1', {
        belongsTo: 'Kothe 1',
        subCategory: 'Zelte / Material',
        icon: 'Stangen',
        quantity: 4,
        location: 'Materialkeller / Stangenlager',
        nextBooking: {
          actionName: 'Pfingstlager',
          dateRange: '14.–17. Mai',
        },
      }),
    ],
  }),

  createMaterial(3, 'T-Hering Kiste', {
    isContainer: true,
    children: [
      createMaterial(301, 'T-Hering', {
        quantity: 20,
      }),
    ],
  }),

  createMaterial(4, 'Nebelmaschine', {
    category: 'sonstiges',
    location: 'Materialkeller / hinten',
    status: 'Beschädigt',
  }),

  createMaterial(5, 'Sudan 1', {
    belongsTo: 'Sudan 1',
    subCategory: 'Zelte',
    icon: 'Sudan',
    isContainer: true,
    nextBooking: {
      actionName: 'Sommerlager',
      dateRange: '18.–25. Juli',
    },
  }),

  createMaterial(6, 'Jurte 1', {
    subCategory: 'Zelte',
    icon: 'Jurte',
    isContainer: true,
  }),

  createMaterial(7, 'SG 20', {
    subCategory: 'Zelte',
    icon: 'SG 20/30',
    isContainer: true,
  }),

  createMaterial(8, 'Topf', {
    category: 'kueche',
    subCategory: 'Küche',
    icon: 'Topf',
    location: 'Materialkeller / hinten',
    status: 'Außer Haus',
    nextBooking: {
      actionName: 'Stufenwochenende',
      dateRange: '05.–07. Juni',
    },
  }),

  createMaterial(9, 'Outdoor Lichterkette', {
    category: 'sonstiges',
    quantity: 2,
    location: 'Gruppenraum',
  }),

  createMaterial(14, 'Werkzeug Kiste', {
    category: 'tools',
    isContainer: true,
  }),
]
