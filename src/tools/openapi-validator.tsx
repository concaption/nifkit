"use client";
import { useCallback } from "react";
import { type ToolProps } from "./kit";
import { StructTool } from "./_dev-validate/struct";
import { checkOpenApi } from "./_dev-validate/openapi-check";

const SAMPLE = `openapi: 3.0.3
info:
  title: Pet Store
  version: 1.0.0
paths:
  /pets:
    get:
      operationId: listPets
      parameters:
        - name: limit
          in: query
          schema:
            type: integer
      responses:
        "200":
          description: A list of pets
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: "#/components/schemas/Pet"
  /pets/{petId}:
    get:
      operationId: listPets
      parameters:
        - name: id
          in: path
          schema:
            type: string
      responses:
        "200":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Pets"
        "2000":
          description: Bad code
components:
  schemas:
    Pet:
      type: object
      required: [id, name]
      properties:
        id: { type: integer }
        name: { type: string }
`;

export default function OpenapiValidator({ t, c }: ToolProps) {
  const check = useCallback(
    async (text: string) => {
      const r = await checkOpenApi(text);
      return { issues: r.issues, stats: [[t.version, r.stats.version || "-"], [t.paths, r.stats.paths], [t.operations, r.stats.operations]] as [string, string | number][] };
    },
    [t],
  );
  return <StructTool t={t} c={c} id="openapi-in" sample={SAMPLE} accept=".yaml,.yml,.json,application/json,text/yaml,text/plain" check={check} reportName="openapi-report.txt" note={t.note} />;
}
