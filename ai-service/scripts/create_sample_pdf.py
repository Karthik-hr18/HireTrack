from pathlib import Path
from fpdf import FPDF

OUTPUT_DIR = Path(__file__).resolve().parent.parent / "sample_docs"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

DOCS = {
    "Candidate_Hiring_FAQ.pdf": """
HireTrack Candidate Hiring FAQ

1. Application Process & Resume Guidelines
Candidates can apply directly through the HireTrack Careers portal. We accept resumes in PDF format up to 5 MB. Please ensure your email address is verified before submitting an application. You may apply to up to two open roles within a 30-day window.

2. Interview Stages & Expected Timelines
Our standard hiring process consists of four stages:
- Stage 1: Resume Screening (3 to 5 business days after application).
- Stage 2: Technical Interview (45-minute live problem-solving and system design discussion).
- Stage 3: HR & Culture Fit Interview (30-minute conversation covering collaboration and career goals).
- Stage 4: Offer & Onboarding Review (issued within 3 business days of final interview).

3. Work Model, Relocation & Visa Sponsorship
Engineering and product roles follow a hybrid work model in Bengaluru, Hyderabad, and Chennai, requiring three in-office days per week (Tuesday through Thursday). Relocation assistance up to INR 75,000 is provided for candidates moving from outside the base city. Currently, we only hire candidates authorized to work in India without visa sponsorship.

4. Re-applying & Accommodations
If you are not selected for a role, you are welcome to apply again after a 6-month cooldown period. Candidates requiring interview accommodations can email recruiting-support@hiretrack.example at least 48 hours before their scheduled interview.
""",
    "Company_Overview_and_Benefits.pdf": """
HireTrack Company Overview & Employee Benefits

1. About HireTrack
HireTrack builds modern recruitment and talent workflow software for fast-growing engineering teams. Our engineering culture emphasizes ownership, clean code reviews, transparent documentation, and asynchronous collaboration across time zones.

2. Core Working Hours & Leave Policy
Standard core collaboration hours are 10:30 AM to 4:30 PM IST, with flexible start and end times around those hours. Full-time employees receive 24 days of paid annual leave, 12 days of sick/wellness leave, and 10 public holidays per calendar year.

3. Health, Learning & Wellness Benefits
All full-time hires receive comprehensive medical insurance covering the employee, spouse, and up to two children (sum insured INR 8,00,000). Every engineer also receives an annual learning stipend of INR 40,000 for courses, books, certifications, and conference tickets, plus a one-time home-office setup allowance of INR 25,000.
""",
}

for filename, content in DOCS.items():
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()
    pdf.set_font("Helvetica", size=11)
    for paragraph in content.strip().split("\n\n"):
        pdf.multi_cell(0, 7, txt=paragraph.strip())
        pdf.ln(4)
    pdf.output(str(OUTPUT_DIR / filename))
    print(f"Created {OUTPUT_DIR / filename}")