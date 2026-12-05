// Starter documents for the LaTeX editor. Only packages every TeX Live server has.
export type TemplateId = "article" | "report" | "cv" | "letter" | "beamer" | "homework";

const ARTICLE = String.raw`\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath, amssymb}
\usepackage{graphicx}
\usepackage{hyperref}

\title{A Short Article}
\author{Your Name}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
This is a short example document. Edit it on the left and press Compile to see the PDF.
\end{abstract}

\section{Introduction}
\label{sec:intro}
LaTeX handles numbering and cross-references for you: see Section~\ref{sec:results}
and Equation~\eqref{eq:gauss}. A citation looks like this~\cite{knuth1984}.

\section{Results}
\label{sec:results}
The Gaussian integral is
\begin{equation}
  \int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}.
  \label{eq:gauss}
\end{equation}

\begin{itemize}
  \item Lists are easy.
  \item So are tables, figures and footnotes\footnote{Like this one.}.
\end{itemize}

\bibliographystyle{plain}
\bibliography{refs}
\end{document}
`;

const REFS = `@book{knuth1984,
  author    = {Donald E. Knuth},
  title     = {The {\\TeX}book},
  publisher = {Addison-Wesley},
  year      = {1984}
}
`;

const REPORT = String.raw`\documentclass[11pt]{report}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath}
\usepackage{graphicx}
\usepackage{hyperref}

\title{Project Report}
\author{Your Name}
\date{\today}

\begin{document}
\maketitle
\tableofcontents

\chapter{Introduction}
State the problem and why it matters.

\chapter{Method}
\section{Setup}
Describe what you did.

\section{Analysis}
\begin{table}[htbp]
  \centering
  \caption{Example results}
  \begin{tabular}{lrr}
    \hline
    Case & Value & Error \\
    \hline
    A & 1.00 & 0.02 \\
    B & 2.50 & 0.05 \\
    \hline
  \end{tabular}
\end{table}

\chapter{Conclusion}
Summarise the findings.

\end{document}
`;

const CV = String.raw`\documentclass[10pt]{article}
\usepackage[margin=0.8in]{geometry}
\usepackage{hyperref}
\usepackage{enumitem}
\setlist{nosep, leftmargin=*}
\pagestyle{empty}
\setlength{\parindent}{0pt}

\newcommand{\entry}[4]{\textbf{#1} \hfill #2\\ \textit{#3}\\[2pt] #4\par\medskip}

\begin{document}
{\LARGE\bfseries Your Name}\\[4pt]
City, Country \textbullet{} you@example.com \textbullet{} \href{https://example.com}{example.com}

\section*{Experience}
\entry{Senior Engineer}{2022 -- present}{Company Name}{%
\begin{itemize}
  \item Led a team of five to ship a product used by 10,000 people.
  \item Cut page load time by 40\%.
\end{itemize}}

\entry{Engineer}{2019 -- 2022}{Another Company}{%
\begin{itemize}
  \item Built the billing system.
\end{itemize}}

\section*{Education}
\entry{BSc Computer Science}{2015 -- 2019}{University Name}{}

\section*{Skills}
Python, TypeScript, SQL, LaTeX

\end{document}
`;

const LETTER = String.raw`\documentclass[11pt]{letter}
\usepackage[margin=1in]{geometry}
\signature{Your Name}
\address{Your Street 1 \\ 12345 City \\ Country}

\begin{document}
\begin{letter}{Recipient Name \\ Company \\ Street 2 \\ 54321 Town}
\opening{Dear Recipient,}

I am writing to ...

Thank you for your time.

\closing{Kind regards,}
\end{letter}
\end{document}
`;

const BEAMER = String.raw`\documentclass{beamer}
\usetheme{Madrid}
\usepackage{amsmath}

\title{Presentation Title}
\author{Your Name}
\date{\today}

\begin{document}

\begin{frame}
  \titlepage
\end{frame}

\begin{frame}{Outline}
  \tableofcontents
\end{frame}

\section{Motivation}
\begin{frame}{Why this matters}
  \begin{itemize}
    \item<1-> First point
    \item<2-> Second point appears on click
  \end{itemize}
\end{frame}

\section{Result}
\begin{frame}{Main result}
  \begin{block}{Theorem}
    For all $n \geq 1$: $\displaystyle\sum_{k=1}^{n} k = \frac{n(n+1)}{2}$.
  \end{block}
\end{frame}

\end{document}
`;

const HOMEWORK = String.raw`\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath, amssymb, amsthm}
\usepackage{enumitem}

\newtheorem*{solution}{Solution}

\title{Homework 1}
\author{Your Name \\ Course 101}
\date{Due: \today}

\begin{document}
\maketitle

\section*{Problem 1}
Show that $\sqrt{2}$ is irrational.

\begin{proof}
Suppose $\sqrt{2} = p/q$ with $\gcd(p, q) = 1$. Then $p^2 = 2q^2$, so $p$ is even...
\end{proof}

\section*{Problem 2}
Solve the system
\begin{align*}
  2x + y &= 5 \\
  x - y &= 1
\end{align*}

\begin{solution}
Adding the equations gives $3x = 6$, so $x = 2$ and $y = 1$.
\end{solution}

\end{document}
`;

export const TEMPLATES: Record<TemplateId, { files: { path: string; data: string }[] }> = {
  article: { files: [{ path: "main.tex", data: ARTICLE }, { path: "refs.bib", data: REFS }] },
  report: { files: [{ path: "main.tex", data: REPORT }] },
  cv: { files: [{ path: "main.tex", data: CV }] },
  letter: { files: [{ path: "main.tex", data: LETTER }] },
  beamer: { files: [{ path: "main.tex", data: BEAMER }] },
  homework: { files: [{ path: "main.tex", data: HOMEWORK }] },
};
