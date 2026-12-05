"use client";
import { ClangTool } from "./_dev-format/ClangTool";
import { type ToolProps } from "./kit";

const SAMPLE = `#include <vector>
#include <iostream>
#include <algorithm>
#include <string>
namespace shop{template<typename T>class Inventory{public:void add(const std::string&name,T qty){items_.emplace_back(name,qty);}
std::vector<std::pair<std::string,T>>lowStock(T limit)const{std::vector<std::pair<std::string,T>>out;std::copy_if(items_.begin(),items_.end(),std::back_inserter(out),[limit](const auto&p){return p.second<limit;});return out;}
private:std::vector<std::pair<std::string,T>>items_;};}
int main(){shop::Inventory<int>inv;inv.add("apples",3);inv.add("pears",40);
for(auto&[name,qty]:inv.lowStock(10))std::cout<<name<<": "<<qty<<'\\n';}
`;

export default function CppFormatter({ t, c }: ToolProps) {
  return <ClangTool t={t} c={c} filename="main.cpp" defaultPreset="Google" accept=".cpp,.cc,.cxx,.c++,.hpp,.hh,.hxx,.h,.ino,text/x-c++src,text/x-c++hdr" sample={SAMPLE} outName="main.cpp" includes />;
}
