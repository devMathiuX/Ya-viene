import { Asset } from "expo-asset";
import page from "../../assets/map/map.html";
import city from "../../assets/map/montevideo.pmtiles";

let file: Promise<ArrayBuffer> | undefined;

export async function mapPage(): Promise<string> {
  return (await fetch(Asset.fromModule(page).uri)).text();
}

export async function readMap(offset: number, length: number): Promise<Uint8Array> {
  file ??= fetch(Asset.fromModule(city).uri).then((response) => response.arrayBuffer());
  return new Uint8Array(await file, offset, length);
}
