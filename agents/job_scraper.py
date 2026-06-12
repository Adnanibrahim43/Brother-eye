import json
import os
from concurrent.futures import ThreadPoolExecutor, as_completed

SETTINGS_JSON = "data/settings.json"
RAW_JOBS_JSON = "data/raw_jobs.json"


def load_settings():
    if not os.path.exists(SETTINGS_JSON):
        return {}
    with open(SETTINGS_JSON, "r") as f:
        return json.load(f)


def save_raw_jobs(jobs):
    with open(RAW_JOBS_JSON, "w") as f:
        json.dump(jobs, f, indent=2)


def dedup_jobs(jobs):
    seen = {}
    for job in jobs:
        url = job.get("url", "")
        if url and url not in seen:
            seen[url] = job
    return list(seen.values())


def run_scraper(site, queries, location, jobs_per_site, progress_callback):
    from agents.naukri_scraper    import scrape as naukri_scrape
    from agents.linkedin_scraper  import scrape as linkedin_scrape
    from agents.indeed_scraper    import scrape as indeed_scrape
    from agents.cutshort_scraper  import scrape as cutshort_scrape
    from agents.instahyre_scraper import scrape as instahyre_scrape
    from agents.internshala_scraper import scrape as internshala_scrape
    from agents.bayt_scraper      import scrape as bayt_scrape
    from agents.wellfound_scraper import scrape as wellfound_scrape
    from agents.naukrigulf_scraper import scrape as naukrigulf_scrape
    from agents.hirect_scraper    import scrape as hirect_scrape

    scraper_map = {
        "naukri":      naukri_scrape,
        "linkedin":    linkedin_scrape,
        "indeed":      indeed_scrape,
        "cutshort":    cutshort_scrape,
        "instahyre":   instahyre_scrape,
        "internshala": internshala_scrape,
        "bayt":        bayt_scrape,
        "wellfound":   wellfound_scrape,
        "naukrigulf":  naukrigulf_scrape,
        "hirect":      hirect_scrape,
    }

    progress_callback({"site": site, "status": "running", "done": 0, "total": jobs_per_site})

    try:
        scrape_fn = scraper_map.get(site)
        if not scrape_fn:
            print(f"[Scraper] No scraper found for site: {site}")
            return []
        results = scrape_fn(queries, location, jobs_per_site)
        progress_callback({"site": site, "status": "done", "done": len(results), "total": jobs_per_site})
        return results
    except Exception as e:
        print(f"[Scraper] ERROR on {site}: {e}")
        progress_callback({"site": site, "status": "error", "done": 0, "total": jobs_per_site})
        return []


def run_all_scrapers(progress_callback=None):
    if progress_callback is None:
        progress_callback = lambda x: None

    settings      = load_settings()
    enabled_sites = settings.get("enabledSites", {})
    queries       = settings.get("queries", ["Machine Learning Engineer"])
    location      = settings.get("location", "Hyderabad")
    jobs_per_site = settings.get("jobsPerSite", 20)

    active_sites = [site for site, enabled in enabled_sites.items() if enabled]
    print(f"[Scraper] Running {len(active_sites)} sites: {active_sites}")

    all_jobs = []

    # run scrapers sequentially to avoid bot detection
    for site in active_sites:
        jobs = run_scraper(site, queries, location, jobs_per_site, progress_callback)
        all_jobs.extend(jobs)

    deduped = dedup_jobs(all_jobs)
    save_raw_jobs(deduped)
    print(f"[Scraper] Total jobs after dedup: {len(deduped)}")

    return deduped
