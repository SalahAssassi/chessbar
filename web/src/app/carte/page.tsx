import type { Metadata } from "next";

import { MapExplorer } from "./map-explorer";

export const metadata: Metadata = {
  title: "Carte des bars partenaires",
  description:
    "Trouve un bar qui accueille des tournois d'échecs près de chez toi, partout en Europe.",
};

export default function MapPage() {
  return (
    <>
      <h1 className="sr-only">Carte des bars partenaires</h1>
      <MapExplorer />
    </>
  );
}
