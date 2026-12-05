"use client";
import { ClangTool } from "./_dev-format/ClangTool";
import { type ToolProps } from "./kit";

const SAMPLE = `using System;using System.Collections.Generic;using System.Linq;
namespace Shop.Orders{public record Order(int Id,string Customer,decimal Total,DateTime Placed);
public class OrderService{private readonly List<Order> _orders=new();
public void Add(Order order){if(order is null)throw new ArgumentNullException(nameof(order));_orders.Add(order);}
public IEnumerable<Order> Recent(int days=7)=>_orders.Where(o=>o.Placed>DateTime.UtcNow.AddDays(-days)).OrderByDescending(o=>o.Placed);
public decimal Revenue{get{return _orders.Sum(o=>o.Total);}}
public async Task<int> CountAsync(){await Task.Delay(10);return _orders.Count;}}}
`;

export default function CsharpFormatter({ t, c }: ToolProps) {
  return <ClangTool t={t} c={c} filename="main.cs" defaultPreset="Microsoft" accept=".cs,.csx,text/x-csharp" sample={SAMPLE} outName="Program.cs" />;
}
