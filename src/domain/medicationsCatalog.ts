export interface GlobalMedicationCatalogEntry {
  id: string
  code: string
  genericName: string
  commercialName: string | null
  presentation: string
  displayName: string
  administrationRoute: string
  suggestedDose: string
  suggestedFrequency: string
  suggestedDuration: string
  active: boolean
}

type RawMedTuple = [
  seq: number,
  code: string,
  genericName: string,
  commercialName: string | null,
  presentation: string,
  administrationRoute: string,
  suggestedDose: string,
  suggestedFrequency: string,
  suggestedDuration: string,
]

const RAW_GLOBAL_MEDICATIONS: RawMedTuple[] = [
  [1, 'MED-ANALG-001', 'Paracetamol', 'Tempra / Tylenol', '500 mg tableta', 'Oral', '1 tableta', 'Cada 8 horas', '5 días'],
  [2, 'MED-ANALG-002', 'Paracetamol', 'Tempra Jarabe', '3.2 g / 100 ml solución oral', 'Oral', '10 ml', 'Cada 6 a 8 horas', '3 días'],
  [3, 'MED-ANALG-003', 'Ibuprofeno', 'Advil / Motrin', '400 mg tableta', 'Oral', '1 tableta', 'Cada 8 horas con alimentos', '5 días'],
  [4, 'MED-ANALG-004', 'Naproxeno', 'Flanax', '500 mg tableta', 'Oral', '1 tableta', 'Cada 12 horas con alimentos', '7 días'],
  [5, 'MED-ANALG-005', 'Ketorolaco', 'Dolac', '10 mg tableta', 'Oral', '1 tableta', 'Cada 6 horas (máximo 5 días)', '5 días'],
  [6, 'MED-ANALG-006', 'Diclofenaco', 'Voltaren', '100 mg tableta liberación prolongada', 'Oral', '1 tableta', 'Cada 24 horas', '7 días'],
  [7, 'MED-ANALG-007', 'Metamizol sódico', 'Neo-Melubrina', '500 mg tableta', 'Oral', '1 tableta', 'Cada 8 horas si hay fiebre o dolor', '3 días'],
  [8, 'MED-ANTIB-001', 'Amoxicilina', 'Amoxil', '500 mg cápsula', 'Oral', '1 cápsula', 'Cada 8 horas', '7 días'],
  [9, 'MED-ANTIB-002', 'Amoxicilina / Ácido clavulánico', 'Augmentin', '875/125 mg tableta', 'Oral', '1 tableta', 'Cada 12 horas', '7 días'],
  [10, 'MED-ANTIB-003', 'Azitromicina', 'Azitrocin', '500 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas', '3 días'],
  [11, 'MED-ANTIB-004', 'Ciprofloxacino', 'Ciproflox', '500 mg tableta', 'Oral', '1 tableta', 'Cada 12 horas', '7 días'],
  [12, 'MED-ANTIB-005', 'Cefalexina', 'Keflex', '500 mg cápsula', 'Oral', '1 cápsula', 'Cada 8 horas', '7 días'],
  [13, 'MED-ANTIB-006', 'Ceftriaxona', 'Rocephin', '1 g solución inyectable', 'Intramuscular', '1 ampolleta', 'Cada 24 horas', '3 días'],
  [14, 'MED-ANTIB-007', 'Metronidazol', 'Flagyl', '500 mg tableta', 'Oral', '1 tableta', 'Cada 8 horas', '7 días'],
  [15, 'MED-ANTIB-008', 'Trimetoprima / Sulfametoxazol', 'Bactrim', '160/800 mg tableta', 'Oral', '1 tableta', 'Cada 12 horas', '7 días'],
  [16, 'MED-CARD-001', 'Losartán', 'Cozaar', '50 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas (mañana)', '30 días'],
  [17, 'MED-CARD-002', 'Losartán', 'Cozaar', '100 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas', '30 días'],
  [18, 'MED-CARD-003', 'Enalapril', 'Renitec', '10 mg tableta', 'Oral', '1 tableta', 'Cada 12 horas', '30 días'],
  [19, 'MED-CARD-004', 'Telmisartán', 'Micardis', '80 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas', '30 días'],
  [20, 'MED-CARD-005', 'Amlodipino', 'Norvas', '5 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas', '30 días'],
  [21, 'MED-CARD-006', 'Metoprolol', 'Lopresor', '100 mg tableta', 'Oral', '1/2 tableta', 'Cada 12 horas', '30 días'],
  [22, 'MED-CARD-007', 'Hidroclorotiazida', 'Rofucal', '25 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas (mañana)', '30 días'],
  [23, 'MED-CARD-008', 'Atorvastatina', 'Lipitor', '20 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas (noche)', '30 días'],
  [24, 'MED-CARD-009', 'Rosuvastatina', 'Crestor', '10 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas (noche)', '30 días'],
  [25, 'MED-CARD-010', 'Ácido acetilsalicílico', 'Aspirina Protect', '100 mg tableta recubierta', 'Oral', '1 tableta', 'Cada 24 horas con comida', '30 días'],
  [26, 'MED-CARD-011', 'Clopidogrel', 'Plavix', '75 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas', '30 días'],
  [27, 'MED-ENDO-001', 'Metformina', 'Glucophage', '850 mg tableta', 'Oral', '1 tableta', 'Cada 12 horas con alimentos', '30 días'],
  [28, 'MED-ENDO-002', 'Metformina liberación prolongada', 'Glucophage XR', '1000 mg tableta LP', 'Oral', '1 tableta', 'Cada 24 horas con la cena', '30 días'],
  [29, 'MED-ENDO-003', 'Glibenclamida', 'Euglucon', '5 mg tableta', 'Oral', '1 tableta', 'Antes del desayuno', '30 días'],
  [30, 'MED-ENDO-004', 'Sitagliptina', 'Januvia', '100 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas', '30 días'],
  [31, 'MED-ENDO-005', 'Insulina glargina', 'Lantus', '100 UI/ml pluma precargada', 'Subcutánea', '14 UI', 'Cada 24 horas (noche)', '30 días'],
  [32, 'MED-ENDO-006', 'Levotiroxina sódica', 'Eutirox', '100 mcg tableta', 'Oral', '1 tableta', 'Cada 24 horas en ayuno', '30 días'],
  [33, 'MED-GAST-001', 'Omeprazol', 'Losec', '20 mg cápsula', 'Oral', '1 cápsula', 'Cada 24 horas 30 min antes del desayuno', '14 días'],
  [34, 'MED-GAST-002', 'Pantoprazol', 'Pantozol', '40 mg tableta gastrorresistente', 'Oral', '1 tableta', 'Cada 24 horas antes del desayuno', '14 días'],
  [35, 'MED-GAST-003', 'Famotidina', 'Pepcid', '40 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas (noche)', '14 días'],
  [36, 'MED-GAST-004', 'Metoclopramida', 'Carnotprim', '10 mg tableta', 'Oral', '1 tableta', 'Cada 8 horas 20 min antes de alimentos', '5 días'],
  [37, 'MED-GAST-005', 'Ondansetrón', 'Zofran', '8 mg tableta', 'Oral', '1 tableta', 'Cada 8 horas si hay náusea', '3 días'],
  [38, 'MED-GAST-006', 'Butilhioscina', 'Buscapina', '10 mg gragea', 'Oral', '1 gragea', 'Cada 8 horas si hay dolor cólico', '5 días'],
  [39, 'MED-GAST-007', 'Loperamida', 'Imodium', '2 mg cápsula', 'Oral', '1 cápsula', 'Después de cada evacuación líquida (máx 4/día)', '2 días'],
  [40, 'MED-RESP-001', 'Salbutamol', 'Ventolin', '100 mcg/dosis aerosol inhalador', 'Inhalatoria', '2 inhalaciones', 'Cada 6 a 8 horas o rescate', '14 días'],
  [41, 'MED-RESP-002', 'Budesonida', 'Pulmicort', '200 mcg/dosis inhalador', 'Inhalatoria', '1 inhalación', 'Cada 12 horas (enjuagar boca después)', '30 días'],
  [42, 'MED-RESP-003', 'Montelukast', 'Singulair', '10 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas (noche)', '30 días'],
  [43, 'MED-ALERG-001', 'Loratadina', 'Clarityne', '10 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas', '7 días'],
  [44, 'MED-ALERG-002', 'Cetirizina', 'Zyrtec', '10 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas (noche)', '7 días'],
  [45, 'MED-INFL-001', 'Prednisona', 'Meticorten', '20 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas por la mañana', '5 días'],
  [46, 'MED-INFL-002', 'Dexametasona', 'Alin', '8 mg / 2 ml solución inyectable', 'Intramuscular', '1 ampolleta', 'Dosis única', '1 día'],
  [47, 'MED-NEUR-001', 'Gabapentina', 'Neurontin', '300 mg cápsula', 'Oral', '1 cápsula', 'Cada 8 horas', '30 días'],
  [48, 'MED-SUPL-001', 'Ácido fólico', 'Afval', '5 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas', '30 días'],
  [49, 'MED-SUPL-002', 'Sulfato ferroso', 'Hemobion', '200 mg tableta', 'Oral', '1 tableta', 'Cada 24 horas alejado de lácteos', '30 días'],
  [50, 'MED-DERM-001', 'Clotrimazol', 'Canesten', '1% crema tópica 30 g', 'Tópica', 'Capa delgada', 'Cada 12 horas en zona afectada', '14 días'],
]

export const GLOBAL_MEDICATIONS_CATALOG: GlobalMedicationCatalogEntry[] = RAW_GLOBAL_MEDICATIONS.map(
  ([seq, code, genericName, commercialName, presentation, administrationRoute, suggestedDose, suggestedFrequency, suggestedDuration]) => ({
    id: `95000000-0000-0000-0000-${String(seq).padStart(12, '0')}`,
    code,
    genericName,
    commercialName,
    presentation,
    displayName: `${genericName} ${presentation}`,
    administrationRoute,
    suggestedDose,
    suggestedFrequency,
    suggestedDuration,
    active: true,
  }),
)

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function searchLocalMedications(
  query: string,
  limit = 15,
): GlobalMedicationCatalogEntry[] {
  const safeLimit = Math.max(1, Math.min(limit, 50))
  const normQuery = normalizeText(query)
  const activeItems = GLOBAL_MEDICATIONS_CATALOG.filter((item) => item.active)

  if (!normQuery) {
    return activeItems.slice(0, safeLimit)
  }

  const scored: Array<{ entry: GlobalMedicationCatalogEntry; rank: number }> = []
  for (const entry of activeItems) {
    const generic = normalizeText(entry.genericName)
    const display = normalizeText(entry.displayName)
    const commercial = entry.commercialName ? normalizeText(entry.commercialName) : ''
    const code = normalizeText(entry.code)

    if (generic.startsWith(normQuery) || display.startsWith(normQuery)) {
      scored.push({ entry, rank: 0 })
    } else if (commercial.startsWith(normQuery)) {
      scored.push({ entry, rank: 1 })
    } else if (
      generic.includes(normQuery) ||
      display.includes(normQuery) ||
      commercial.includes(normQuery) ||
      code.includes(normQuery)
    ) {
      scored.push({ entry, rank: 2 })
    }
  }

  scored.sort((a, b) => a.rank - b.rank || a.entry.displayName.localeCompare(b.entry.displayName, 'es'))
  return scored.slice(0, safeLimit).map((item) => item.entry)
}
