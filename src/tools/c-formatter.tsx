"use client";
import { ClangTool } from "./_dev-format/ClangTool";
import { type ToolProps } from "./kit";

const SAMPLE = `#include <string.h>
#include <stdlib.h>
#include <stdio.h>
typedef struct node{int value;struct node*next;}node_t;
static node_t*push(node_t*head,int value){node_t*n=malloc(sizeof *n);if(!n){perror("malloc");exit(1);}
n->value=value;n->next=head;return n;}
int main(int argc,char**argv){node_t*list=NULL;for(int i=1;i<argc;i++)list=push(list,atoi(argv[i]));
for(node_t*p=list;p;p=p->next){printf("%d\\n",p->value);}
while(list){node_t*next=list->next;free(list);list=next;}return 0;}
`;

export default function CFormatter({ t, c }: ToolProps) {
  return <ClangTool t={t} c={c} filename="main.c" defaultPreset="LLVM" accept=".c,.h,text/x-c,text/x-csrc,text/x-chdr" sample={SAMPLE} outName="main.c" includes />;
}
