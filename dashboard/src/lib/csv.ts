import Papa from 'papaparse'

/** Lê um CSV servido em /dados/... (UTF-8, cabeçalho na primeira linha) e devolve as linhas como objetos. */
export async function lerCsv<T extends Record<string, string>>(url: string): Promise<T[]> {
  const resp = await fetch(url)
  if (!resp.ok) throw new Error(`${resp.status} ao buscar ${url}`)
  const texto = await resp.text()
  const { data, errors } = Papa.parse<T>(texto, { header: true, skipEmptyLines: true })
  if (errors.length) console.warn(`Avisos ao ler ${url}:`, errors)
  return data
}
