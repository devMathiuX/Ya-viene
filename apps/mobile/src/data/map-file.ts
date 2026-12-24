import { Asset } from "expo-asset";
import { File } from "expo-file-system";
import page from "../../assets/map/map.html";
import city from "../../assets/map/montevideo.pmtiles";

let loaded: Promise<Uint8Array> | undefined;

async function localFile(module: number): Promise<File> {
  const asset = await Asset.fromModule(module).downloadAsync();
  return new File(asset.localUri!);
}

export async function mapPage(): Promise<string> {
  return (await localFile(page)).text();
}

/**
 * Un pedazo del mapa guardado en la app. El archivo entero (3,4 MB) queda en memoria: abrirlo con `File.open()`
 * pide también permiso de escritura, y en un iPhone los archivos de la app son de solo lectura.
 */
export async function readMap(offset: number, length: number): Promise<Uint8Array> {
  loaded ??= localFile(city).then((file) => file.bytes());
  try {
    return (await loaded).subarray(offset, offset + length);
  } catch (error) {
    // «Reintentar» vuelve a leerlo.
    loaded = undefined;
    throw error;
  }
}
