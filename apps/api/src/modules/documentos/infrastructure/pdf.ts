import { extractText, getDocumentProxy } from 'unpdf';

/** Texto de cada página, en orden, para poder citar la página exacta. */
export async function textoDePdf(archivo: Uint8Array): Promise<string[]> {
  // Se copia porque la librería se queda con el buffer que recibe.
  const pdf = await getDocumentProxy(new Uint8Array(archivo));
  const { text } = await extractText(pdf, { mergePages: false });
  return text;
}
