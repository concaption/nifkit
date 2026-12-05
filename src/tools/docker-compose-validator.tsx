"use client";
import { useCallback } from "react";
import { type ToolProps } from "./kit";
import { StructTool } from "./_dev-validate/struct";
import { checkCompose } from "./_dev-validate/compose-check";

const SAMPLE = `version: "3.8"
services:
  web:
    image: nginx
    ports:
      - "80:80"
      - "8080:80800"
    depends_on:
      - api
    networks: [frontend]
    restart: allways
  api:
    build: ./api
    environment:
      - DB_HOST=db
      - DB_PASSWORD=hunter2
    depends_on:
      db:
        condition: service_healthy
    volumes:
      - appdata:/data
      - logs:/var/log/app
    port:
      - "3000:3000"
  db:
    image: postgres:16
    healthcheck:
      test: ["CMD", "pg_isready"]
      interval: 10s
networks:
  backend: {}
volumes:
  appdata:
`;

export default function DockerComposeValidator({ t, c }: ToolProps) {
  const check = useCallback(async (text: string) => {
    const r = await checkCompose(text);
    return { issues: r.issues, stats: [[t.services, r.stats.services], [t.networks, r.stats.networks], [t.volumes, r.stats.volumes]] as [string, number][] };
  }, [t]);
  return <StructTool t={t} c={c} id="compose-in" sample={SAMPLE} accept=".yml,.yaml,text/yaml,text/plain" check={check} reportName="compose-report.txt" note={t.note} />;
}
