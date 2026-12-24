import { Asset } from "expo-asset";
import { File, type FileHandle } from "expo-file-system";
import page from "../../assets/map/map.html";
import city from "../../assets/map/montevideo.pmtiles";

let opened: Promise<FileHandle> | undefined;

async function localFile(module: number): Promise<File> {
  const asset = await Asset.fromModule(module).downloadAsync();
  return new File(asset.localUri!);
}

export async function mapPage(): Promise<string> {
  return (await localFile(page)).text();
}

/** Un pedazo del mapa guardado en la app. */
export async function readMap(offset: number, length: number): Promise<Uint8Array> {
  opened ??= localFile(city).then((file) => file.open());
  try {
    const handle = await opened;
    // Mover y leer van juntos, sin esperas en el medio: puede haber varios pedidos a la vez.
    handle.offset = offset;
    return handle.readBytesSync(length);
  } catch (error) {
    opened = undefined;
    throw error;
  }
}
