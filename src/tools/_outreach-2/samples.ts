// Example inputs for the outreach-2 tools (fictional people and companies).

export const SAMPLE_LEADS = `First Name,Last Name,Email,Company,Title,Website
Sarah,Connor,sarah.connor@cyberdyne-labs.com,"Cyberdyne Labs, Inc.",VP Operations,https://cyberdyne-labs.com
JOHN,o'brien,John.OBrien@Gmial.com,O'Brien Plumbing LLC,Owner,obrienplumbing.com
Dr. Maria,García-López PhD,maria@garcia-dental.es,Clínica Dental García S.L.,Founder,garcia-dental.es
,Wong,info@harbourtea.co.uk,The Harbour Tea Company Ltd,,harbourtea.co.uk
"Robert ""Bob""",Miller Jr.,bob.miller@millerlogistics.com,MILLER LOGISTICS GROUP,Head of Sales,millerlogistics.com
Aisha,Khan,aisha.khan@mailinator.com,Nimbus Analytics GmbH,Data Lead,nimbus-analytics.de
Tom,Becker,tom..becker@acme,Acme Widgets | We Make Widgets Better,CTO,acmewidgets.io
sarah,connor,Sarah.Connor@cyberdyne-labs.com,Cyberdyne Labs Inc,VP Ops,cyberdyne-labs.com
Liam,Nguyen 🚀,liam@brightpath.io,BrightPath (formerly PathCo),Growth,brightpath.io
Emma,Schmidt,emma.schmidt@outlook.con,Schmidt & Partner AG,Partner,schmidt-partner.ch
`;

export const SAMPLE_PEOPLE = `first_name,last_name,domain
Sarah,Connor,cyberdyne-labs.com
Liam,Nguyen,brightpath.io
María,García-López,garcia-dental.es
Tom,Becker,acmewidgets.io
`;

export const SAMPLE_COMPANIES = `company
Cyberdyne Labs, Inc.
The Harbour Tea Company Ltd
MILLER LOGISTICS GROUP
Acme Widgets | We Make Widgets Better
Clínica Dental García S.L.
Nimbus Analytics GmbH
BrightPath (formerly PathCo)
Schmidt & Partner AG
northwind.io
IBM Corp.
Société Générale S.A.
Fresh Foods Pty Ltd - Organic Produce Delivered
`;

export const SAMPLE_DOMAINS = `sarah@cyberdyne-labs.com
bob@millerlogistics.com
someone@gmail.com
maria@garcia-dental.es
github.com
microsoft.com
zoho.com
`;

export const SAMPLE_EMAIL = `Hi {{first_name|there}},

Noticed {{company}} just opened a second warehouse in Leeds. Congrats on the growth.

When teams add a site, order routing usually turns into a spreadsheet job for someone in ops. We built a small tool that assigns orders to the nearest warehouse automatically, and Harbour Freight cut their manual routing time by about 70% in the first month.

Would it be worth a 15-minute look next week to see if it fits how {{company}} works today?

Best,
Alex`;

export const SAMPLE_SUBJECTS = `quick question about {{company}}
Congrats on the Leeds warehouse
URGENT: FREE trial ends today!!!
{routing idea|idea for your ops team} for {{first_name}}
Saw your post on order routing - had a thought`;

export const SAMPLE_HTML = `<!doctype html><html><head><style>.x{color:red}</style></head><body>
<div style="display:none;max-height:0;overflow:hidden">Your December update is inside</div>
<table width="100%"><tr><td>
<h1>December product update</h1>
<p>Hi Sam,</p>
<p>Three things shipped this month:</p>
<ul><li><strong>Faster imports</strong> for big lead lists</li><li>A new <a href="https://example.com/inbox?utm_source=newsletter&amp;utm_medium=email">shared inbox</a></li><li>Dark mode</li></ul>
<p>Read the <a href="https://example.com/changelog">full changelog</a> or reply to this email with questions.</p>
<img src="https://example.com/banner.png" alt="Product banner">
<hr>
<p style="font-size:12px">Example Inc, 1 Main St, Springfield<br>You can <a href="https://example.com/unsub">unsubscribe</a> at any time.</p>
</td></tr></table></body></html>`;
