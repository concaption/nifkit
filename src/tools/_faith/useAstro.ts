"use client";
// React hook that loads ./astro on demand: null while loading (show a skeleton), then the helpers.
//
//   const A = useAstro();          // { astro, error }
//   if (!A.astro) return <Skeleton />;
import { useEffect, useState } from "react";
import { loadAstro, type Astro } from "./astro";

export function useAstro() {
  const [astro, setAstro] = useState<Astro | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    loadAstro().then(
      (a) => alive && setAstro(a),
      (e: unknown) => alive && setError(String(e)),
    );
    return () => {
      alive = false;
    };
  }, []);
  return { astro, error };
}
