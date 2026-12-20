import re,sys
BASE=open('../dv2/DevLive.html').read()
SYM='''<symbol id="i-ig" viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="5"></rect><circle cx="12" cy="12" r="4"></circle><circle cx="17" cy="7" r=".6"></circle></symbol>
<symbol id="i-yt" viewBox="0 0 24 24"><rect x="2.5" y="5.5" width="19" height="13" rx="4"></rect><path d="M10 9.5v5l4.5-2.5z"></path></symbol>
<symbol id="i-gh" viewBox="0 0 24 24"><circle cx="6" cy="6" r="2"></circle><circle cx="6" cy="18" r="2"></circle><circle cx="18" cy="8" r="2"></circle><path d="M6 8v8M18 10c0 4-6 3-10 6"></path></symbol>
<symbol id="i-dc" viewBox="0 0 24 24"><path d="M5 7c2-1.2 4-1.8 7-1.8S17 5.8 19 7c1.5 3 2.2 6 2 10-1.6 1.2-3 1.8-4.5 2.2l-1-1.8M5 7c-1.5 3-2.2 6-2 10 1.6 1.2 3 1.8 4.5 2.2l1-1.8M8 17c2.6.8 5.4.8 8 0"></path><circle cx="9" cy="12" r="1"></circle><circle cx="15" cy="12" r="1"></circle></symbol>
<symbol id="i-xx" viewBox="0 0 24 24"><path d="M5 4l14 16M19 4L5 20"></path></symbol>
<symbol id="i-tw" viewBox="0 0 24 24"><path d="M5 4h14v10l-4 4h-3l-3 3v-3H5z"></path><path d="M12 8v4M16 8v4"></path></symbol>
<symbol id="i-tt" viewBox="0 0 24 24"><path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5M14 4c.4 2.4 2 4 4.5 4.2"></path></symbol>
<symbol id="i-lnk" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"></path></symbol>
<symbol id="i-cl" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"></path></symbol>
<symbol id="i-cr" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"></path></symbol>
<symbol id="i-cal" viewBox="0 0 24 24"><path d="M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4"></path></symbol>
<symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"></path></symbol>
<symbol id="i-trash" viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3"></path></symbol>
<symbol id="i-pen" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"></path></symbol>
<symbol id="i-copy" viewBox="0 0 24 24"><path d="M9 9h10v11H9zM5 15V4h10"></path></symbol>
<symbol id="i-download" viewBox="0 0 24 24"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"></path></symbol>
<symbol id="i-upload" viewBox="0 0 24 24"><path d="M12 16V5M7 9l5-5 5 5M5 20h14"></path></symbol>
</defs></svg>'''
