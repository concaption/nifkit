"use client";
import { useState } from "react";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { IndentSelect, WidthField, indentWidth, type Indent } from "./_dev-format/controls";
import { prettierFormat } from "./_dev-format/engines";
import { type ToolProps } from "./kit";

const SAMPLE = `package com.example.orders;
import java.util.*;import java.util.stream.Collectors;
public class OrderService{private final Map<String,List<Order>> byCustomer=new HashMap<>();
public void add(Order order){byCustomer.computeIfAbsent(order.customerId(),k->new ArrayList<>()).add(order);}
public List<Order> openOrders(String customerId){return byCustomer.getOrDefault(customerId,List.of()).stream().filter(o->o.status()==Status.OPEN).sorted(Comparator.comparing(Order::createdAt).reversed()).collect(Collectors.toList());}
public record Order(String id,String customerId,Status status,long createdAt){}
enum Status{OPEN,SHIPPED,CANCELLED}}
`;

export default function JavaFormatter({ t, c }: ToolProps) {
  const [width, setWidth] = useState(80);
  const [indent, setIndent] = useState<Indent>("4");
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".java,text/x-java,text/x-java-source"
      sample={SAMPLE}
      outName="Main.java"
      deps={[width, indent]}
      run={(src) => prettierFormat(src, "java", ["java"], { printWidth: width, tabWidth: indentWidth(indent), useTabs: indent === "tab" })}
      controls={
        <>
          <WidthField t={t} value={width} onChange={setWidth} />
          <IndentSelect t={t} value={indent} onChange={setIndent} />
        </>
      }
      engine={t.engine}
    />
  );
}
