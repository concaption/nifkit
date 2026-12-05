"use client";
import { type ToolProps } from "./kit";
import UseCase from "./_focus/UseCase";

export default function AmbientSoundMixer({ t }: ToolProps) {
  return <UseCase t={t} showPresets />;
}
