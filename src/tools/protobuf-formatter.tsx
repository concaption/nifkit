"use client";
import { ClangTool } from "./_dev-format/ClangTool";
import { type ToolProps } from "./kit";

const SAMPLE = `syntax="proto3";
package shop.v1;
import "google/protobuf/timestamp.proto";
option go_package="example.com/shop/gen/shopv1";
service OrderService{rpc GetOrder(GetOrderRequest)returns(Order);rpc ListOrders(ListOrdersRequest)returns(stream Order){option deprecated=true;}}
message Order{string id=1;string customer_id=2;repeated LineItem items=3;Status status=4;google.protobuf.Timestamp created_at=5;
map<string,string> labels=6;
enum Status{STATUS_UNSPECIFIED=0;STATUS_OPEN=1;STATUS_SHIPPED=2;}}
message LineItem{string sku=1;int32 quantity=2 [json_name="qty"];int64 price_cents=3;}
message GetOrderRequest{string id=1;}
message ListOrdersRequest{int32 page_size=1;string page_token=2;}
`;

export default function ProtobufFormatter({ t, c }: ToolProps) {
  return <ClangTool t={t} c={c} filename="main.proto" defaultPreset="Google" accept=".proto,text/x-protobuf" sample={SAMPLE} outName="service.proto" />;
}
