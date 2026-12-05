"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { IndentSelect, WidthField, indentWidth, type Indent } from "./_dev-format/controls";
import { prettierFormat } from "./_dev-format/engines";
import { Check, MoreOptions, type ToolProps } from "./kit";

const SAMPLE = `<?php
namespace App\\Http\\Controllers;
use App\\Models\\Post;use Illuminate\\Http\\Request;
class PostController extends Controller{public function __construct(private readonly PostRepository $posts){}
public function index(Request $request){$query=Post::query()->where('published',true)->when($request->tag,fn($q,$tag)=>$q->whereHas('tags',fn($t)=>$t->where('slug',$tag)))->latest();
return view('posts.index',['posts'=>$query->paginate(15),'title'=>"Posts tagged {$request->tag}"]);}
public function show(int $id):Post{$post=$this->posts->find($id);if(!$post){abort(404);}return $post;}}
`;

type Brace = "per-cs" | "1tbs";

export default function PhpFormatter({ t, c }: ToolProps) {
  const [width, setWidth] = useState(80);
  const [indent, setIndent] = useState<Indent>("4");
  const [brace, setBrace] = useState<Brace>("per-cs");
  const [single, setSingle] = useState(true);
  const [trailing, setTrailing] = useState(true);
  const [version, setVersion] = useState("8.3");
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".php,.phtml,.inc,application/x-httpd-php,text/x-php"
      sample={SAMPLE}
      outName="index.php"
      deps={[width, indent, brace, single, trailing, version]}
      run={(src) =>
        prettierFormat(src, "php", ["php"], {
          printWidth: width,
          tabWidth: indentWidth(indent),
          useTabs: indent === "tab",
          braceStyle: brace,
          singleQuote: single,
          trailingCommaPHP: trailing,
          phpVersion: version,
        })
      }
      controls={
        <div className="flex w-full flex-col gap-3">
          <div className="flex flex-wrap items-end gap-4">
            <Select
              label={t.braceStyle}
              containerClassName="w-56"
              value={brace}
              onChange={(v) => setBrace(v as Brace)}
              options={[
                { value: "per-cs", label: t.bracePer },
                { value: "1tbs", label: t.brace1tbs },
              ]}
            />
            <WidthField t={t} value={width} onChange={setWidth} />
            <IndentSelect t={t} value={indent} onChange={setIndent} />
            <Check label={t.singleQuote} v={single} set={setSingle} />
          </div>
          <MoreOptions c={c}>
            <Select
              label={t.phpVersion}
              containerClassName="w-36"
              value={version}
              onChange={setVersion}
              options={["7.0", "7.1", "7.2", "7.3", "7.4", "8.0", "8.1", "8.2", "8.3", "8.4"].map((v) => ({ value: v, label: `PHP ${v}` }))}
            />
            <Check label={t.trailingComma} v={trailing} set={setTrailing} />
          </MoreOptions>
        </div>
      }
      engine={t.engine}
    />
  );
}
