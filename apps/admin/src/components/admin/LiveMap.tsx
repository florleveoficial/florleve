import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export type LiveMapPoint = {
  lat: number;
  lng: number;
  kind: "visitor" | "order";
  label: string;
};

// Mapa Live View (Leaflet + OpenStreetMap, sem chave de API).
// circleMarkers evitam assets de ícone; só cidade/região aproximada.
export function LiveMap({
  points,
  onMapReady,
}: {
  points: LiveMapPoint[];
  onMapReady?: (fit: () => void) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const pointsRef = useRef(points);
  pointsRef.current = points;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const container = containerRef.current;
    const timer = window.setTimeout(() => {
      if (mapRef.current) return;
      const map = L.map(container, {
        center: [-15.78, -47.93],
        zoom: 4,
        scrollWheelZoom: true,
      });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 18,
      }).addTo(map);
      layerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      map.invalidateSize();
      onMapReady?.(() => {
        const pts = pointsRef.current;
        if (!pts.length || !mapRef.current) return;
        mapRef.current.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng])), {
          padding: [32, 32],
          maxZoom: 10,
        });
      });
    }, 50);
    return () => {
      window.clearTimeout(timer);
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Monta uma vez; pontos atualizam pelo efeito abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const layer = layerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();
    for (const point of points) {
      const marker = L.circleMarker([point.lat, point.lng], {
        radius: point.kind === "order" ? 9 : 7,
        color: point.kind === "order" ? "#16A34A" : "#0284C7",
        weight: 2,
        fillColor: point.kind === "order" ? "#16A34A" : "#0284C7",
        fillOpacity: 0.55,
      }).bindTooltip(point.label, { direction: "top" });
      layer.addLayer(marker);
    }
    if (points.length) {
      map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), {
        padding: [32, 32],
        maxZoom: 10,
      });
    }
  }, [points]);

  return <div ref={containerRef} className="h-[300px] w-full sm:h-[420px]" />;
}
