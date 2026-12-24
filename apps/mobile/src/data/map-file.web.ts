import { Asset } from "expo-asset";
import page from "../../assets/map/map.html";
import city from "../../assets/map/montevideo.pmtiles";

let loaded: Promise<Uint8Array> | undefined;

export async function mapPage(): Promise<string> {
  return (await fetch(Asset.fromModule(page).uri)).text();
}

export async function readMap(offset: number, length: number): Promise<Uint8Array> {
  loaded ??= fetch(Asset.fromModule(city).uri).then(async (response) => new Uint8Array(await response.arrayBuffer()));
  try {
    return (await loaded).subarray(offset, offset + length);
  } catch (error) {
    loaded = undefined;
    throw error;
  }
}
