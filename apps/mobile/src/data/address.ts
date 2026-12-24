import { buildAddressIndex, type AddressIndex, type PlaceData } from "../lib/address";

let index: AddressIndex | undefined;

/** Las direcciones vienen dentro de la app. Se leen recién la primera vez que alguien busca. */
export function addressIndex(): AddressIndex {
  return (index ??= buildAddressIndex(require("../../assets/places.json") as PlaceData));
}
