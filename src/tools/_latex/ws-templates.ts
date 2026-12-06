// Starter projects for the LaTeX workspace. Each one is compiled in the test suite with its engine; only classes and
// packages the TeX Live server (texlive.texlyre.org, 2020 snapshot) has are used.
import type { EngineKind } from "./engine";
import { TEMPLATES } from "./templates";

export type WsTemplateId =
  | "paper"
  | "conference"
  | "thesis"
  | "beamer"
  | "academicCv"
  | "modernCv"
  | "coverLetter"
  | "formalLetter"
  | "homework"
  | "labReport"
  | "poster"
  | "book"
  | "tikz"
  | "xelatex"
  | "blank";

export type WsTemplate = { id: WsTemplateId; engine: EngineKind; main: string; files: { path: string; data: string }[] };

const tex = (s: string) => s.replace(/^\n/, "");

const PAPER = tex(String.raw`
\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath, amssymb}
\usepackage{graphicx}
\usepackage{booktabs}
\usepackage[numbers]{natbib}
\usepackage{hyperref}
\usepackage{cleveref}

\title{A Research Paper Title}
\author{First Author \and Second Author}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
State the problem, what you did, and what you found, in four or five sentences.
\end{abstract}

\section{Introduction}
\label{sec:intro}
Prior work~\citep{knuth1984, lamport1994} laid the ground. We show the main result in
\cref{sec:results} and summarise it in \cref{tab:results}.

\section{Method}
\label{sec:method}
The quantity of interest is
\begin{equation}
  E = \sum_{i=1}^{n} \left( y_i - \hat{y}_i \right)^2 .
  \label{eq:error}
\end{equation}

\section{Results}
\label{sec:results}
\Cref{eq:error} drops by half with the new method.

\begin{table}[htbp]
  \centering
  \caption{Error by method.}
  \label{tab:results}
  \begin{tabular}{lrr}
    \toprule
    Method & Error & Time (s) \\
    \midrule
    Baseline & 0.42 & 1.3 \\
    Ours     & 0.21 & 1.1 \\
    \bottomrule
  \end{tabular}
\end{table}

\section{Conclusion}
Summarise and point to future work.

\bibliographystyle{plainnat}
\bibliography{refs}
\end{document}
`);

const PAPER_BIB = tex(String.raw`
@book{knuth1984,
  author    = {Donald E. Knuth},
  title     = {The {\TeX}book},
  publisher = {Addison-Wesley},
  year      = {1984}
}

@book{lamport1994,
  author    = {Leslie Lamport},
  title     = {{\LaTeX}: A Document Preparation System},
  publisher = {Addison-Wesley},
  edition   = {2},
  year      = {1994}
}
`);

const CONFERENCE = tex(String.raw`
\documentclass[conference]{IEEEtran}
\usepackage{amsmath, amssymb}
\usepackage{graphicx}
\usepackage{cite}

\begin{document}

\title{Conference Paper Title}
\author{\IEEEauthorblockN{First Author}
\IEEEauthorblockA{Department, University\\ City, Country\\ first@example.com}
\and
\IEEEauthorblockN{Second Author}
\IEEEauthorblockA{Company\\ City, Country\\ second@example.com}}

\maketitle

\begin{abstract}
This two-column template follows the IEEE conference layout. Replace this text with your abstract.
\end{abstract}

\begin{IEEEkeywords}
keyword one, keyword two, keyword three
\end{IEEEkeywords}

\section{Introduction}
\label{sec:intro}
Two-column papers keep figures narrow. Cite like this~\cite{knuth1984}.

\section{Approach}
\label{sec:approach}
Our model minimises
\begin{equation}
  \mathcal{L}(\theta) = \frac{1}{N}\sum_{i=1}^{N} \ell\big(f_\theta(x_i), y_i\big).
  \label{eq:loss}
\end{equation}

\section{Experiments}
Section~\ref{sec:approach} and Equation~\eqref{eq:loss} define the setup.

\section{Conclusion}
Short and to the point.

\bibliographystyle{IEEEtran}
\bibliography{refs}

\end{document}
`);

const CONF_BIB = tex(String.raw`
@book{knuth1984,
  author    = {Donald E. Knuth},
  title     = {The {\TeX}book},
  publisher = {Addison-Wesley},
  year      = {1984}
}
`);

const THESIS = tex(String.raw`
\documentclass[12pt, a4paper]{report}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath, amssymb, amsthm}
\usepackage{graphicx}
\usepackage{setspace}
\usepackage[hidelinks]{hyperref}

\onehalfspacing
\newtheorem{theorem}{Theorem}[chapter]

\begin{document}

\begin{titlepage}
  \centering
  {\Large University Name\par}
  \vspace{3cm}
  {\huge\bfseries Thesis Title\par}
  \vspace{1.5cm}
  {\Large Your Name\par}
  \vfill
  A thesis submitted for the degree of\\ Master of Science\par
  \vspace{1cm}
  {\large \today\par}
\end{titlepage}

\begin{abstract}
One page that says what the thesis is about and what it found.
\end{abstract}

\tableofcontents
\listoftables

\include{chapters/introduction}
\include{chapters/background}
\include{chapters/conclusion}

\appendix
\chapter{Extra Material}
Anything that does not fit the main text.

\bibliographystyle{plain}
\bibliography{refs}
\end{document}
`);

const TH_INTRO = tex(String.raw`
\chapter{Introduction}
\label{chap:intro}
This chapter lives in its own file, \texttt{chapters/introduction.tex}. Background follows in
Chapter~\ref{chap:background}. Knuth's book~\cite{knuth1984} is a classic.
`);

const TH_BACKGROUND = tex(String.raw`
\chapter{Background}
\label{chap:background}

\section{Definitions}
\begin{theorem}
  \label{thm:sum}
  For every $n \geq 1$, $\sum_{k=1}^{n} k = n(n+1)/2$.
\end{theorem}

\begin{proof}
  By induction on $n$.
\end{proof}

\section{Data}
\begin{table}[htbp]
  \centering
  \caption{Example data}
  \label{tab:data}
  \begin{tabular}{lr}
    \hline
    Item & Count \\
    \hline
    A & 12 \\
    B & 7 \\
    \hline
  \end{tabular}
\end{table}
`);

const TH_CONCLUSION = tex(String.raw`
\chapter{Conclusion}
\label{chap:conclusion}
Theorem~\ref{thm:sum} and Table~\ref{tab:data} summarise the work.
`);

const MODERN_CV = tex(String.raw`
\documentclass[11pt, a4paper, sans]{moderncv}
\moderncvstyle{classic}
\moderncvcolor{blue}
\usepackage[scale=0.8]{geometry}

\name{Your}{Name}
\title{Software Engineer}
\address{Street 1}{City}{Country}
\phone[mobile]{+1 555 0100}
\email{you@example.com}
\homepage{example.com}

\begin{document}
\makecvtitle

\section{Experience}
\cventry{2022--now}{Senior Engineer}{Company}{City}{}{Led a team of five and shipped a product used by 10,000 people.}
\cventry{2019--2022}{Engineer}{Another Company}{City}{}{Built the billing system.}

\section{Education}
\cventry{2015--2019}{BSc Computer Science}{University}{City}{}{}

\section{Skills}
\cvitem{Languages}{Python, TypeScript, SQL}
\cvitem{Tools}{Git, Docker, \LaTeX}

\end{document}
`);

const ACADEMIC_CV = tex(String.raw`
\documentclass[11pt]{article}
\usepackage[margin=0.9in]{geometry}
\usepackage{enumitem}
\usepackage[hidelinks]{hyperref}
\usepackage{titlesec}
\setlist{nosep, leftmargin=*}
\pagestyle{empty}
\setlength{\parindent}{0pt}
\titleformat{\section}{\large\bfseries}{}{0pt}{}[\titlerule]

\newcommand{\entry}[3]{\textbf{#1} \hfill #2\\ #3\par\smallskip}

\begin{document}
{\LARGE\bfseries Dr. Your Name}\\[3pt]
Assistant Professor, Department of Physics, University Name\\
you@example.edu \textbullet{} \href{https://example.edu}{example.edu} \textbullet{} ORCID 0000-0000-0000-0000

\section{Research Interests}
Condensed matter theory, numerical methods, machine learning for physics.

\section{Appointments}
\entry{Assistant Professor, University Name}{2021--present}{}
\entry{Postdoctoral Fellow, Institute Name}{2018--2021}{}

\section{Education}
\entry{PhD in Physics, University Name}{2018}{Thesis: \textit{A Title}. Advisor: Prof. Name.}
\entry{BSc in Physics, College Name}{2013}{}

\section{Publications}
\begin{enumerate}[label={[\arabic*]}]
  \item \textbf{Y. Name}, A. Coauthor. \textquotedblleft A paper title.\textquotedblright \textit{Phys. Rev. B} 101, 012345 (2020).
  \item A. Coauthor, \textbf{Y. Name}. \textquotedblleft Another title.\textquotedblright \textit{Nature Physics} 15, 100 (2019).
\end{enumerate}

\section{Grants and Awards}
\entry{Early Career Grant, Funding Agency}{2022}{}

\section{Teaching}
\entry{Quantum Mechanics I (undergraduate)}{2021--2023}{}

\end{document}
`);

const COVER_LETTER = tex(String.raw`
\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\usepackage[hidelinks]{hyperref}
\setlength{\parindent}{0pt}
\setlength{\parskip}{0.8em}
\pagestyle{empty}

\begin{document}
\begin{flushright}
Your Name\\
City, Country\\
you@example.com\\[1em]
\today
\end{flushright}

Hiring Manager\\
Company Name\\
Street, City

Dear Hiring Manager,

I am applying for the Software Engineer role. In my current job I lead a team of five and
shipped a product used by 10,000 people, which is the kind of work this role describes.

Three things I would bring: careful engineering, clear writing, and a habit of measuring results.

I would welcome the chance to talk. Thank you for your time.

Sincerely,\\[2.5em]
Your Name
\end{document}
`);

const LAB_REPORT = tex(String.raw`
\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath}
\usepackage{siunitx}
\usepackage{booktabs}
\usepackage{pgfplots}
\pgfplotsset{compat=1.16}

\title{Lab Report: Measuring $g$ with a Pendulum}
\author{Your Name \\ Lab partner: Partner Name}
\date{\today}

\begin{document}
\maketitle

\section{Aim}
Measure the gravitational acceleration $g$ from the period of a simple pendulum.

\section{Theory}
For small angles the period is
\begin{equation}
  T = 2\pi\sqrt{\frac{L}{g}} \quad\Rightarrow\quad g = \frac{4\pi^2 L}{T^2}.
  \label{eq:period}
\end{equation}

\section{Data}
\begin{table}[htbp]
  \centering
  \caption{Measured periods.}
  \label{tab:data}
  \begin{tabular}{S[table-format=1.2] S[table-format=1.3]}
    \toprule
    {$L$ (\si{\metre})} & {$T$ (\si{\second})} \\
    \midrule
    0.25 & 1.003 \\
    0.50 & 1.419 \\
    0.75 & 1.738 \\
    1.00 & 2.006 \\
    \bottomrule
  \end{tabular}
\end{table}

\begin{figure}[htbp]
  \centering
  \begin{tikzpicture}
    \begin{axis}[width=0.7\linewidth, xlabel={$L$ (m)}, ylabel={$T^2$ (s$^2$)}, grid=major]
      \addplot[only marks, mark=*] coordinates {(0.25,1.006) (0.5,2.014) (0.75,3.021) (1.0,4.024)};
      \addplot[domain=0:1.05, samples=2] {4.024*x};
    \end{axis}
  \end{tikzpicture}
  \caption{$T^2$ against $L$ with a line through the origin.}
  \label{fig:fit}
\end{figure}

\section{Result}
The slope in Figure~\ref{fig:fit} gives $g = \SI{9.81 \pm 0.05}{\metre\per\second\squared}$ using Equation~\eqref{eq:period}.

\section{Discussion}
Name the main sources of error and how to reduce them.
\end{document}
`);

const POSTER = tex(String.raw`
\documentclass[25pt, a0paper, portrait]{tikzposter}
\usepackage{amsmath}
\title{Poster Title}
\author{First Author, Second Author}
\institute{University Name}
\usetheme{Default}

\begin{document}
\maketitle

\begin{columns}
  \column{0.5}
  \block{Introduction}{
    What question does the work answer, and why does it matter?
  }
  \block{Method}{
    The model is
    \[ y = \beta_0 + \beta_1 x + \varepsilon . \]
  }

  \column{0.5}
  \block{Results}{
    \begin{tikzfigure}[A simple figure]
      \begin{tikzpicture}
        \draw[thick, ->] (0,0) -- (10,0) node[right] {$x$};
        \draw[thick, ->] (0,0) -- (0,6) node[above] {$y$};
        \draw[very thick, blue] (0,1) -- (9,5.5);
      \end{tikzpicture}
    \end{tikzfigure}
  }
  \block{Conclusion}{
    One or two sentences people remember.
  }
\end{columns}

\end{document}
`);

const BOOK = tex(String.raw`
\documentclass[11pt, openany]{book}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath}
\usepackage[hidelinks]{hyperref}

\title{Book Title}
\author{Author Name}
\date{\today}

\begin{document}
\frontmatter
\maketitle
\tableofcontents

\chapter{Preface}
Why this book exists and who it is for.

\mainmatter
\part{Foundations}
\input{chapters/chapter1}

\part{Practice}
\chapter{Second Chapter}
\label{chap:two}
Chapter~\ref{chap:one} set things up; this one puts them to work.

\backmatter
\chapter{Afterword}
Thanks for reading.
\end{document}
`);

const BOOK_CH1 = tex(String.raw`
\chapter{First Chapter}
\label{chap:one}
\section{A Section}
Books use \verb|\chapter|, \verb|\part| and front, main and back matter.
\section{Another Section}
\begin{equation}
  e^{i\pi} + 1 = 0
\end{equation}
`);

const TIKZ = tex(String.raw`
\documentclass[tikz, border=8pt]{standalone}
\usetikzlibrary{arrows.meta, positioning}

\begin{document}
\begin{tikzpicture}[
  box/.style={draw, rounded corners, minimum width=2.4cm, minimum height=1cm, fill=blue!10},
  >=Stealth
]
  \node[box] (in) {Input};
  \node[box, right=1.5cm of in] (model) {Model};
  \node[box, right=1.5cm of model] (out) {Output};
  \draw[->, thick] (in) -- (model);
  \draw[->, thick] (model) -- (out);
  \draw[->, thick, dashed] (out.south) to[bend left=30] node[below] {feedback} (in.south);
\end{tikzpicture}
\end{document}
`);

const XELATEX = tex(String.raw`
% !TEX program = xelatex
\documentclass[12pt]{article}
\usepackage[margin=1in]{geometry}
\usepackage{fontspec}
\usepackage{unicode-math}
\setmainfont{TeX Gyre Pagella}
\setsansfont{TeX Gyre Heros}
\setmonofont{TeX Gyre Cursor}
\setmathfont{TeX Gyre Pagella Math}

\title{A XeLaTeX Document}
\author{Your Name}
\date{\today}

\begin{document}
\maketitle

\section{Unicode in, Unicode out}
XeLaTeX reads UTF-8 directly: café, naïve, Zürich, Ελληνικά, Кириллица.
Fonts are chosen by name with \texttt{fontspec}: this is Pagella, \textsf{this is Heros}
and \texttt{this is Cursor}.

\section{Math}
With \texttt{unicode-math} you can type symbols directly: $α + β = γ$ and
\[ ∫_0^∞ e^{-x^2}\,dx = \frac{\sqrt{π}}{2}. \]

\end{document}
`);

const BLANK = tex(String.raw`
\documentclass{article}

\begin{document}
Start writing here.
\end{document}
`);

const tplFile = (id: keyof typeof TEMPLATES, path: string) => TEMPLATES[id].files.find((f) => f.path === path)!.data;

export const WS_TEMPLATES: WsTemplate[] = [
  { id: "paper", engine: "pdftex", main: "main.tex", files: [{ path: "main.tex", data: PAPER }, { path: "refs.bib", data: PAPER_BIB }] },
  { id: "conference", engine: "pdftex", main: "main.tex", files: [{ path: "main.tex", data: CONFERENCE }, { path: "refs.bib", data: CONF_BIB }] },
  {
    id: "thesis",
    engine: "pdftex",
    main: "main.tex",
    files: [
      { path: "main.tex", data: THESIS },
      { path: "chapters/introduction.tex", data: TH_INTRO },
      { path: "chapters/background.tex", data: TH_BACKGROUND },
      { path: "chapters/conclusion.tex", data: TH_CONCLUSION },
      { path: "refs.bib", data: CONF_BIB },
    ],
  },
  { id: "beamer", engine: "pdftex", main: "main.tex", files: [{ path: "main.tex", data: tplFile("beamer", "main.tex") }] },
  { id: "academicCv", engine: "pdftex", main: "main.tex", files: [{ path: "main.tex", data: ACADEMIC_CV }] },
  { id: "modernCv", engine: "pdftex", main: "main.tex", files: [{ path: "main.tex", data: MODERN_CV }] },
  { id: "coverLetter", engine: "pdftex", main: "main.tex", files: [{ path: "main.tex", data: COVER_LETTER }] },
  { id: "formalLetter", engine: "pdftex", main: "main.tex", files: [{ path: "main.tex", data: tplFile("letter", "main.tex") }] },
  { id: "homework", engine: "pdftex", main: "main.tex", files: [{ path: "main.tex", data: tplFile("homework", "main.tex") }] },
  { id: "labReport", engine: "pdftex", main: "main.tex", files: [{ path: "main.tex", data: LAB_REPORT }] },
  { id: "poster", engine: "pdftex", main: "main.tex", files: [{ path: "main.tex", data: POSTER }] },
  { id: "book", engine: "pdftex", main: "main.tex", files: [{ path: "main.tex", data: BOOK }, { path: "chapters/chapter1.tex", data: BOOK_CH1 }] },
  { id: "tikz", engine: "pdftex", main: "main.tex", files: [{ path: "main.tex", data: TIKZ }] },
  { id: "xelatex", engine: "xetex", main: "main.tex", files: [{ path: "main.tex", data: XELATEX }] },
  { id: "blank", engine: "pdftex", main: "main.tex", files: [{ path: "main.tex", data: BLANK }] },
];

export const wsTemplate = (id: WsTemplateId) => WS_TEMPLATES.find((t) => t.id === id) ?? WS_TEMPLATES[0];
