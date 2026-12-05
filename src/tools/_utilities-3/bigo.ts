// Time and space complexity reference data. "-" means not applicable / not supported.

export const DS_COLS = ["accessAvg", "searchAvg", "insertAvg", "deleteAvg", "accessWorst", "searchWorst", "insertWorst", "deleteWorst", "space"] as const;
export type DSRow = [string, ...string[]];

export const DATA_STRUCTURES: DSRow[] = [
  ["Array", "1", "n", "n", "n", "1", "n", "n", "n", "n"],
  ["Dynamic array (amortized append)", "1", "n", "1*", "n", "1", "n", "n", "n", "n"],
  ["Stack", "n", "n", "1", "1", "n", "n", "1", "1", "n"],
  ["Queue", "n", "n", "1", "1", "n", "n", "1", "1", "n"],
  ["Singly linked list", "n", "n", "1", "1", "n", "n", "1", "1", "n"],
  ["Doubly linked list", "n", "n", "1", "1", "n", "n", "1", "1", "n"],
  ["Skip list", "log n", "log n", "log n", "log n", "n", "n", "n", "n", "n log n"],
  ["Hash table", "-", "1", "1", "1", "-", "n", "n", "n", "n"],
  ["Binary search tree", "log n", "log n", "log n", "log n", "n", "n", "n", "n", "n"],
  ["Cartesian tree (treap)", "-", "log n", "log n", "log n", "-", "n", "n", "n", "n"],
  ["B-tree", "log n", "log n", "log n", "log n", "log n", "log n", "log n", "log n", "n"],
  ["Red-black tree", "log n", "log n", "log n", "log n", "log n", "log n", "log n", "log n", "n"],
  ["Splay tree", "-", "log n", "log n", "log n", "-", "log n*", "log n*", "log n*", "n"],
  ["AVL tree", "log n", "log n", "log n", "log n", "log n", "log n", "log n", "log n", "n"],
  ["KD tree", "log n", "log n", "log n", "log n", "n", "n", "n", "n", "n"],
  ["Trie (key length k)", "k", "k", "k", "k", "k", "k", "k", "k", "n k"],
  ["Binary heap", "-", "n", "log n", "log n", "-", "n", "log n", "log n", "n"],
];

export const SORT_COLS = ["best", "average", "worst", "space", "stable"] as const;
export const SORTS: [string, string, string, string, string, boolean][] = [
  ["Quicksort", "n log n", "n log n", "n^2", "log n", false],
  ["Merge sort", "n log n", "n log n", "n log n", "n", true],
  ["Timsort", "n", "n log n", "n log n", "n", true],
  ["Heapsort", "n log n", "n log n", "n log n", "1", false],
  ["Introsort", "n log n", "n log n", "n log n", "log n", false],
  ["Bubble sort", "n", "n^2", "n^2", "1", true],
  ["Insertion sort", "n", "n^2", "n^2", "1", true],
  ["Selection sort", "n^2", "n^2", "n^2", "1", false],
  ["Tree sort (balanced)", "n log n", "n log n", "n log n", "n", true],
  ["Shell sort", "n log n", "n^(4/3)", "n^(3/2)", "1", false],
  ["Bucket sort", "n + k", "n + k", "n^2", "n", true],
  ["Radix sort (LSD)", "n k", "n k", "n k", "n + k", true],
  ["Counting sort", "n + k", "n + k", "n + k", "k", true],
  ["Cubesort", "n", "n log n", "n log n", "n", true],
];

export const ALGORITHMS: [string, string, string, string][] = [
  // name, time, space, note key
  ["Binary search", "log n", "1", "nSorted"],
  ["Linear search", "n", "1", ""],
  ["Breadth-first search (BFS)", "V + E", "V", "nAdjList"],
  ["Depth-first search (DFS)", "V + E", "V", "nAdjList"],
  ["Topological sort (Kahn / DFS)", "V + E", "V", ""],
  ["Dijkstra (binary heap)", "(V + E) log V", "V", "nNonNeg"],
  ["Dijkstra (Fibonacci heap)", "E + V log V", "V", "nNonNeg"],
  ["Bellman-Ford", "V E", "V", "nNegEdges"],
  ["Floyd-Warshall", "V^3", "V^2", "nAllPairs"],
  ["A* search", "E", "V", "nHeuristic"],
  ["Prim (binary heap)", "E log V", "V", ""],
  ["Kruskal (union-find)", "E log E", "V", ""],
  ["Union-find (path compression + rank)", "a(n)", "n", "nAckermann"],
  ["Kosaraju / Tarjan SCC", "V + E", "V", ""],
  ["Edmonds-Karp max flow", "V E^2", "V + E", ""],
  ["KMP string search", "n + m", "m", ""],
  ["Rabin-Karp", "n + m", "1", "nWorstNM"],
  ["Matrix multiplication (naive)", "n^3", "n^2", ""],
  ["Fast exponentiation", "log n", "1", ""],
  ["Euclid's GCD", "log(min(a, b))", "1", ""],
  ["Sieve of Eratosthenes", "n log log n", "n", ""],
  ["Fast Fourier transform", "n log n", "n", ""],
  ["Travelling salesman (Held-Karp)", "2^n n^2", "2^n n", ""],
  ["Generating all permutations", "n!", "n", ""],
  ["Generating all subsets", "2^n", "n", ""],
];

export const HEAPS: [string, string, string, string, string, string][] = [
  // name, find-min, delete-min, insert, decrease-key, merge
  ["Binary heap", "1", "log n", "log n", "log n", "n"],
  ["Binomial heap", "log n", "log n", "1*", "log n", "log n"],
  ["Pairing heap", "1", "log n*", "1", "log n*", "1"],
  ["Fibonacci heap", "1", "log n*", "1", "1*", "1"],
  ["Sorted array", "1", "1", "n", "n", "m + n"],
  ["Unsorted array", "n", "n", "1", "1", "1"],
];

/** Rank used to colour a complexity, from 0 (excellent) to 5 (horrible). */
export function rank(c: string): number {
  const s = c.replace(/\*/g, "").trim();
  if (s === "-" || s === "") return -1;
  if (s.includes("!") || s.includes("2^")) return 5;
  if (/\^\(/.test(s)) return 3;
  if (/\^[23]/.test(s) || /\bV E\b/.test(s)) return 4;
  if (/^log\b|^log\(/.test(s)) return 1;
  if (s.includes("log")) return 3;
  if (s === "1" || s === "a(n)") return 0;
  return 2;
}

export const CURVES: { id: string; label: string; f: (n: number) => number }[] = [
  { id: "1", label: "O(1)", f: () => 1 },
  { id: "logn", label: "O(log n)", f: (n) => Math.log2(Math.max(1, n)) },
  { id: "n", label: "O(n)", f: (n) => n },
  { id: "nlogn", label: "O(n log n)", f: (n) => n * Math.log2(Math.max(1, n)) },
  { id: "n2", label: "O(n^2)", f: (n) => n * n },
  { id: "2n", label: "O(2^n)", f: (n) => Math.pow(2, n) },
  { id: "nf", label: "O(n!)", f: (n) => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; } },
];
