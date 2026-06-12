import requests
import time
from config import NAUKRI_COOKIE

API_URL   = "https://www.naukri.com/jobapi/v3/search"
APP_ID    = "109"
SYSTEM_ID = "Naukri"

HEADERS = {
    "appid":        APP_ID,
    "systemid":     SYSTEM_ID,
    "Content-Type": "application/json",
    "User-Agent":   "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36",
    "Cookie":       NAUKRI_COOKIE,
}


def build_params(keyword, location, page=1, count=20):
    keyword_slug  = keyword.lower().replace(" ", "-")
    location_slug = location.lower().replace(" ", "-")
    seo_key       = keyword_slug + "-jobs-in-" + location_slug
    return {
        "noOfResults": count,
        "urlType":     "search_by_key_loc",
        "searchType":  "adv",
        "location":    location,
        "keyword":     keyword,
        "pageNo":      page,
        "seoKey":      seo_key,
        "src":         "directSearch",
        "latLong":     "",
    }


def parse_job(job):
    location   = ""
    experience = ""
    salary     = ""
    for p in job.get("placeholders", []):
        if p["type"] == "location":
            location = p["label"]
        elif p["type"] == "experience":
            experience = p["label"]
        elif p["type"] == "salary":
            salary = p["label"]

    skills   = []
    tags_raw = job.get("tagsAndSkills", "")
    if tags_raw:
        skills = [s.strip() for s in tags_raw.split(",") if s.strip()]

    jd_url   = job.get("jdURL", "")
    full_url = "https://www.naukri.com" + jd_url if jd_url else ""

    return {
        "title":       job.get("title", ""),
        "company":     job.get("companyName", ""),
        "location":    location,
        "experience":  experience,
        "salary":      salary,
        "skills":      skills,
        "url":         full_url,
        "description": job.get("jobDescription", ""),
        "site":        "naukri",
        "date_posted": job.get("footerPlaceholderLabel", ""),
        "job_id":      job.get("jobId", ""),
    }


def scrape(queries, location, jobs_per_site):
    all_jobs  = []
    seen_urls = set()

    for query in queries:
        if len(all_jobs) >= jobs_per_site:
            break

        page     = 1
        per_page = min(20, jobs_per_site)
        print("[Naukri] Querying: " + query + " in " + location)

        while len(all_jobs) < jobs_per_site:
            params = build_params(query, location, page=page, count=per_page)
            try:
                resp = requests.get(API_URL, headers=HEADERS, params=params, timeout=15)
                if resp.status_code != 200:
                    print("[Naukri] HTTP " + str(resp.status_code) + " on page " + str(page))
                    break

                data     = resp.json()
                job_list = data.get("jobDetails", [])
                if not job_list:
                    print("[Naukri] No more jobs on page " + str(page))
                    break

                for job in job_list:
                    parsed = parse_job(job)
                    if parsed["url"] in seen_urls:
                        continue
                    seen_urls.add(parsed["url"])
                    all_jobs.append(parsed)
                    if len(all_jobs) >= jobs_per_site:
                        break

                page += 1
                time.sleep(1)

            except Exception as e:
                print("[Naukri] Error: " + str(e))
                break

    print("[Naukri] Scraped " + str(len(all_jobs)) + " jobs.")
    return all_jobs