"use client";
// One click listener and one favourites subscription for every static star on the page (CardGrid's tool
// cards), instead of a client component per card. Keeps each star's pressed state, label
// and look in step with FavouriteButton.
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useFavourites } from "@/lib/favourites";
import { useUi } from "./UiProvider";
import { FAV_ICON_ON, FAV_ON, FAV_STATIC_OFF } from "./fav-star";

export default function FavDelegate() {
  const { favs, toggle } = useFavourites();
  const ui = useUi();
  const path = usePathname();

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const b = (e.target as Element | null)?.closest?.("button[data-fav]");
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      toggle(b.getAttribute("data-fav")!);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [toggle]);

  useEffect(() => {
    const set = new Set(favs);
    document.querySelectorAll<HTMLButtonElement>("button[data-fav]").forEach((b) => {
      const on = set.has(b.dataset.fav!);
      if ((b.getAttribute("aria-pressed") === "true") === on && b.dataset.favInit) return;
      b.dataset.favInit = "1";
      // The tool name: data-fav-name, else the card's title (static cards leave the attribute out to stay small).
      const name = b.dataset.favName ?? b.parentElement?.querySelector(".tcard-name")?.textContent ?? "";
      const label = (on ? ui.removeFavourite : ui.addFavourite).replace("{name}", name);
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", label);
      b.title = label;
      b.classList.remove(...(on ? FAV_STATIC_OFF : FAV_ON));
      b.classList.add(...(on ? FAV_ON : FAV_STATIC_OFF));
      const icon = b.querySelector("svg");
      if (icon) for (const c of FAV_ICON_ON) icon.classList.toggle(c, on);
    });
  }, [favs, ui, path]);
  return null;
}
