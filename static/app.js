
/* Cafe Scout */

const DEFAULT_COORDS = {
    lat: 39.1031,
    lon: -84.512
};

const map = L.map("map").setView(
    [DEFAULT_COORDS.lat, DEFAULT_COORDS.lon],
    13
);

L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
        attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19
    }
).addTo(map);

const markersLayer = L.layerGroup().addTo(map);

const cafeIcon = L.divIcon({
    className: "",
    html: '<div class="cafe-marker">☕</div>',
    iconSize: [34, 34],
    iconAnchor: [17, 17]
});

const searchForm = document.getElementById("search-form");
const searchInput = document.getElementById("search-input");
const searchBtn = document.getElementById("btn-search");
const locateBtn = document.getElementById("btn-locate");
const radiusSelect = document.getElementById("radius-select");
const statusEl = document.getElementById("status");
const resultsEl = document.getElementById("results");

let currentLocation = DEFAULT_COORDS;
let activeRequest = 0;

function setStatus(message, isError = false) {
    statusEl.textContent = message;
    statusEl.classList.toggle("is-error", isError);
}

function distanceMiles(lat1, lon1, lat2, lon2) {
    const radians = value => value * Math.PI / 180;

    const dLat = radians(lat2 - lat1);
    const dLon = radians(lon2 - lon1);

    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(radians(lat1)) *
        Math.cos(radians(lat2)) *
        Math.sin(dLon / 2) ** 2;

    return 3958.8 * 2 *
        Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function createCafeCard(cafe, distance, marker) {
    const card = document.createElement("li");
    card.className = "result-card";
    card.tabIndex = 0;

    const header = document.createElement("div");
    header.className = "result-header";

    const title = document.createElement("h3");
    title.className = "result-title";
    title.textContent = cafe.name || "Unnamed Café";

    const distanceLabel = document.createElement("span");
    distanceLabel.className = "distance-label";
    distanceLabel.textContent = `${distance.toFixed(1)} mi`;

    header.append(title, distanceLabel);

    const address = document.createElement("p");
    address.className = "result-meta";
    address.textContent =
        cafe.address || "Address unavailable";

    const directions = document.createElement("a");
    directions.className = "directions-link";
    directions.textContent = "Get directions";

    directions.href =
        "https://www.google.com/maps/dir/?api=1&destination=" +
        encodeURIComponent(`${cafe.lat},${cafe.lon}`);

    directions.target = "_blank";
    directions.rel = "noopener noreferrer";

    directions.addEventListener("click", event => {
        event.stopPropagation();
    });

    function focusCafe() {
        map.setView([cafe.lat, cafe.lon], 17);
        marker.openPopup();

        if (window.innerWidth <= 900) {
            document.querySelector(".map-panel")
                .scrollIntoView({ behavior: "smooth" });
        }
    }

    card.addEventListener("click", focusCafe);

    card.addEventListener("keydown", event => {
        if (event.target === card &&
            (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            focusCafe();
        }
    });

    card.append(header, address, directions);

    return card;
}

function renderCafes(cafes) {
    markersLayer.clearLayers();
    resultsEl.replaceChildren();

    if (!cafes.length) {
        setStatus("No cafés found. Try another location.");
        return;
    }

    const sortedCafes = cafes
        .filter(cafe =>
            Number.isFinite(cafe.lat) &&
            Number.isFinite(cafe.lon)
        )
        .map(cafe => ({
            ...cafe,
            distance: distanceMiles(
                currentLocation.lat,
                currentLocation.lon,
                cafe.lat,
                cafe.lon
            )
        }))
        .sort((a, b) => a.distance - b.distance);

    setStatus(`${sortedCafes.length} cafés found`);

    sortedCafes.forEach(cafe => {
        const marker = L.marker(
            [cafe.lat, cafe.lon],
            { icon: cafeIcon }
        ).addTo(markersLayer);

        const popup = document.createElement("div");

        const name = document.createElement("strong");
        name.textContent = cafe.name || "Café";

        const address = document.createElement("p");
        address.textContent = cafe.address || "";

        popup.append(name, address);
        marker.bindPopup(popup);

        const card = createCafeCard(
            cafe,
            cafe.distance,
            marker
        );

        resultsEl.appendChild(card);
    });
}

async function loadCafes(lat, lon) {
    const requestId = ++activeRequest;

    currentLocation = { lat, lon };

    const radius = Number(radiusSelect.value);

    setStatus("Searching for nearby cafés...");

    resultsEl.replaceChildren();
    markersLayer.clearLayers();

    const params = new URLSearchParams({
        lat,
        lon,
        radius
    });

    try {
        const response = await fetch(
            `/api/cafes?${params.toString()}`
        );

        if (!response.ok) {
            throw new Error("Unable to retrieve cafés");
        }

        const data = await response.json();

        if (requestId !== activeRequest) return;

        const cafes = Array.isArray(data.cafes)
            ? data.cafes
            : [];

        const filteredCafes = cafes.filter(cafe =>
            distanceMiles(lat, lon, cafe.lat, cafe.lon)
                <= radius / 1609.344
        );

        map.setView(
            [lat, lon],
            radius <= 3219 ? 14 : 12
        );

        renderCafes(filteredCafes);

    } catch (error) {
        if (requestId !== activeRequest) return;

        console.error(error);

        setStatus(
            "Unable to load cafés. Please try again.",
            true
        );
    }
}

async function searchLocation() {
    const query = searchInput.value.trim();

    if (!query) {
        setStatus("Please enter a city or location.", true);
        return;
    }

    searchBtn.disabled = true;
    searchBtn.textContent = "Searching...";

    setStatus("Finding your location...");

    try {
        const params = new URLSearchParams({
            q: query,
            format: "jsonv2",
            limit: "1"
        });

        const response = await fetch(
            `https://nominatim.openstreetmap.org/search?${params}`
        );

        if (!response.ok) {
            throw new Error("Location search failed");
        }

        const locations = await response.json();

        if (!locations.length) {
            setStatus("Location not found.", true);
            return;
        }

        await loadCafes(
            Number(locations[0].lat),
            Number(locations[0].lon)
        );

    } catch (error) {
        console.error(error);
        setStatus("Search failed. Please try again.", true);

    } finally {
        searchBtn.disabled = false;
        searchBtn.textContent = "Search";
    }
}

function useMyLocation() {
    if (!navigator.geolocation) {
        setStatus("Location services are unavailable.", true);
        return;
    }

    locateBtn.disabled = true;
    setStatus("Finding your current location...");

    navigator.geolocation.getCurrentPosition(
        async position => {
            try {
                await loadCafes(
                    position.coords.latitude,
                    position.coords.longitude
                );
            } finally {
                locateBtn.disabled = false;
            }
        },

        () => {
            locateBtn.disabled = false;

            setStatus(
                "Location unavailable. Try searching for a city.",
                true
            );
        },

        {
            enableHighAccuracy: false,
            timeout: 15000,
            maximumAge: 60000
        }
    );
}

searchForm.addEventListener("submit", event => {
    event.preventDefault();
    searchLocation();
});

locateBtn.addEventListener("click", useMyLocation);

radiusSelect.addEventListener("change", () => {
    loadCafes(
        currentLocation.lat,
        currentLocation.lon
    );
});

/* Default location: Cincinnati */

loadCafes(
    DEFAULT_COORDS.lat,
    DEFAULT_COORDS.lon
);
