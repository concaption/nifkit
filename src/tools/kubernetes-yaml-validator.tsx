"use client";
import { useCallback, useState } from "react";
import { Check, Controls, type ToolProps } from "./kit";
import { StructTool } from "./_dev-validate/struct";
import { checkK8s } from "./_dev-validate/k8s-check";

const SAMPLE = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web_app
  labels:
    app: web
spec:
  replicas: 3
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: website
    spec:
      containers:
        - name: web
          image: nginx:latest
          ports:
            - containerPort: 80
          env:
            - name: WORKERS
              value: 4
---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  type: NodePort
  selector:
    app: web
  ports:
    - port: 80
      targetPort: 80
      nodePort: 8080
---
apiVersion: extensions/v1beta1
kind: Ingress
metadata:
  name: web
spec:
  rules:
    - http:
        paths:
          - path: /
            backend:
              serviceName: web
              servicePort: 80
`;

export default function KubernetesYamlValidator({ t, c }: ToolProps) {
  const [practice, setPractice] = useState(true);
  const check = useCallback(
    async (text: string) => {
      const r = await checkK8s(text, { practice });
      return { issues: r.issues, stats: [[t.docs, r.stats.docs], [t.kinds, r.stats.kinds || "-"]] as [string, string | number][] };
    },
    [t, practice],
  );
  return (
    <StructTool
      t={t}
      c={c}
      id="k8s-in"
      sample={SAMPLE}
      accept=".yml,.yaml,text/yaml,text/plain"
      check={check}
      deps={[practice]}
      reportName="k8s-report.txt"
      note={t.note}
      controls={
        <Controls>
          <Check label={t.practice} v={practice} set={setPractice} />
        </Controls>
      }
    />
  );
}
