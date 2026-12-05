"use client";
import { useState } from "react";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { formatHcl } from "./_dev-format/hcl";
import { Check, Segmented, type ToolProps } from "./kit";

const SAMPLE = `terraform {
required_providers {
aws = {
source="hashicorp/aws"
version="~> 5.0"
}
}
}
variable "environment" {
type=string
default   =   "staging"
description="Deployment environment"
}
resource "aws_instance"   "web"{
ami="ami-0c55b159cbfafe1f0"
instance_type=var.environment=="prod"?"t3.large":"t3.micro"
count=var.instance_count
tags={Name="web-\${var.environment}",Team="platform"}
user_data=<<-EOT
    #!/bin/bash
    echo "hello" > /var/www/index.html
  EOT
    lifecycle {
        ignore_changes=[tags["Owner"]]
    }
}
output "public_ips" { value = aws_instance.web[*].public_ip }
`;

export default function TerraformFormatter({ t, c }: ToolProps) {
  const [indent, setIndent] = useState<"2" | "4">("2");
  const [align, setAlign] = useState(true);
  const [collapseBlank, setCollapseBlank] = useState(true);
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".tf,.tfvars,.hcl,.nomad,.pkr.hcl,text/plain"
      sample={SAMPLE}
      outName="main.tf"
      deps={[indent, align, collapseBlank]}
      run={(src) => formatHcl(src, { indent: Number(indent), align, collapseBlank })}
      controls={
        <>
          <Segmented label={t.indent} showLabel value={indent} onChange={setIndent} options={[{ value: "2", label: "2" }, { value: "4", label: "4" }]} />
          <Check label={t.align} v={align} set={setAlign} />
          <Check label={t.collapseBlank} v={collapseBlank} set={setCollapseBlank} />
        </>
      }
      engine={t.engine}
    />
  );
}
