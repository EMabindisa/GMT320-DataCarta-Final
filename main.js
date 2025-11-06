Cesium.Ion.defaultAccessToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqdGkiOiJiMzViMGI2YS05MGI4LTQ0YjgtYTEzMS00MGY4YjhmNzc5YTAiLCJpZCI6MzI5NjU4LCJpYXQiOjE3NTQ1NTUyMTJ9.hhMVPWwFZttUCOe2-z2iol-eQm_TF2eI5sBCuR1DqZw';

// Create Viewer with terrain
const viewer = new Cesium.Viewer("cesiumContainer", {
    terrain: Cesium.Terrain.fromWorldTerrain(),
    baseLayerPicker: true,
    geocoder: false,
    timeline: false,
    animation: false
});

// Fly to Hatfield Campus
viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(28.2314, -25.7550, 300),
    orientation: {
        heading: Cesium.Math.toRadians(0),
        pitch: Cesium.Math.toRadians(-35)
    }
});

// Global datasource references
let buildingsDataSource = null;
let suitableBuildingsDataSource = null;
let pathDataSource = null;
let gardensDataSource = null;
let selectedBuilding = null;
let previousMaterial = null;

// Helper function to safely get property values
function getPropertyValue(entity, keys = []) {
    if (!entity || !entity.properties) return undefined;
    if (typeof entity.properties.getValue === 'function') {
        try {
            const bag = entity.properties.getValue(Cesium.JulianDate.now()) || {};
            for (const k of keys) if (bag[k] !== undefined) return bag[k];
        } catch (e) { /* ignore */ }
    }
    for (const k of keys) {
        const prop = entity.properties?.[k];
        if (prop === undefined) continue;
        if (typeof prop.getValue === 'function') {
            try {
                const v = prop.getValue(Cesium.JulianDate.now());
                if (v !== undefined) return v;
            } catch (e) { /* ignore */ }
        } else {
            return prop;
        }
    }
    return undefined;
}

// Load 3D Buildings
Cesium.GeoJsonDataSource.load("Buildings.geojson").then((dataSource) => {
    buildingsDataSource = dataSource;
    viewer.dataSources.add(dataSource);
    const entities = dataSource.entities.values;
    for (let entity of entities) {
        if (entity.polygon) {
            entity.polygon.material = Cesium.Color.PINK;
            entity.polygon.outline = true;
            entity.polygon.outlineColor = Cesium.Color.BLACK;
            
            const height = getPropertyValue(entity, ['Building Height','Height','height','HEIGHT']) || 10;
            entity.polygon.extrudedHeight = new Cesium.ConstantProperty(Number(height));
            entity.polygon.heightReference = Cesium.HeightReference.CLAMP_TO_GROUND;
            entity.polygon.extrudedHeightReference = Cesium.HeightReference.RELATIVE_TO_GROUND;

            // Calculate roof area
            const positions = entity.polygon.hierarchy.getValue().positions;
            let area = 0;
            for (let i = 0; i < positions.length; i++) {
                const j = (i + 1) % positions.length;
                const cart1 = Cesium.Cartographic.fromCartesian(positions[i]);
                const cart2 = Cesium.Cartographic.fromCartesian(positions[j]);
                area += cart1.longitude * cart2.latitude - cart2.longitude * cart1.latitude;
            }
            area = Math.abs(area) * 6371000 * 6371000 / 2;
            entity.properties.addProperty('Roof Area', `${Math.round(area)} m²`);
        }
    }
}).catch((e) => {
    console.warn("Buildings.geojson not found or failed to load", e);
});

// Load paths
Cesium.GeoJsonDataSource.load("paths.geojson").then((dataSource) => {
    pathDataSource = dataSource;
    viewer.dataSources.add(dataSource);
    const entities = dataSource.entities.values;
    for (let entity of entities) {
        if (entity.polyline) {
            entity.polyline.material = Cesium.Color.CORNFLOWERBLUE;
            entity.polyline.width = 3;
            entity.polyline.clampToGround = true;
        }
    }
}).catch((e) => {
    console.warn("paths.geojson not found", e);
});

// Load remaining 2D layers as 3D models
const otherLayers = [
    "Compost_Bins.geojson",
    "Food_Stall.geojson"
];

for (const file of otherLayers) {
    Cesium.GeoJsonDataSource.load(file).then((dataSource) => {
        viewer.dataSources.add(dataSource);
        const entities = dataSource.entities.values;
        
        for (let entity of entities) {
            if (file === "Compost_Bins.geojson") {
                entity.billboard = undefined;
                entity.model = {
                    uri: './a_recyclecompost_bin..glb',
                    scale: 0.5,
                    minimumPixelSize: 16,
                    heightReference: Cesium.HeightReference.CLAMP_TO_GROUND
                };
                entity.properties.addProperty('pickUpTimes', 'Monday, Wednesday, Friday: 08:00');
                entity.properties.addProperty('capacity', Math.floor(Math.random() * (500 - 200 + 1)) + 200 + ' kg');
                entity.properties.addProperty('currentFill', Math.floor(Math.random() * 100) + '%');
                entity.properties.addProperty('wasteType', 'Organic Waste - Vegetables');
            } else if (file === "Food_Stall.geojson") {
                entity.billboard = undefined;
                entity.model = {
                    uri: './Market Stand.glb',
                    scale: 1.0,
                    minimumPixelSize: 32,
                    heightReference: Cesium.HeightReference.CLAMP_TO_GROUND
                };
                entity.properties.addProperty('operatingHours', 'Mon-Fri: 07:00-18:00');
                entity.properties.addProperty('vegetableCapacity', Math.floor(Math.random() * (300 - 100 + 1)) + 100 + ' units');
                entity.properties.addProperty('availableVegetables', ['Carrots','Tomatoes','Spinach','Potatoes','Cabbage'].join(', '));
                entity.properties.addProperty('serviceType', 'Pick-up Only');
            }
        }
    }).catch(e => console.warn(`${file} not found`, e));
}

// Load Gardens.geojson if it exists
fetch("Gardens.geojson")
    .then(response => {
        if (!response.ok) throw new Error("Gardens.geojson not found");
        return Cesium.GeoJsonDataSource.load("Gardens.geojson");
    })
    .then((dataSource) => {
        console.log("Gardens.geojson loaded successfully");
        gardensDataSource = dataSource;
        viewer.dataSources.add(dataSource);
        const entities = dataSource.entities.values;
        
        entities.forEach((entity, index) => {
            if (entity.polygon) {
                const buildingHeight = getPropertyValue(entity, ['Building Height', 'Height', 'height', 'HEIGHT', 'building_height']) || 15;
                const heightInMeters = Number(buildingHeight);
                
                entity.polygon.material = Cesium.Color.DARKGREEN.withAlpha(0.7);
                entity.polygon.outline = true;
                entity.polygon.outlineColor = Cesium.Color.DARKGREEN;
                entity.polygon.height = new Cesium.ConstantProperty(heightInMeters);
                entity.polygon.heightReference = Cesium.HeightReference.CLAMP_TO_GROUND;
                entity.polygon.extrudedHeight = new Cesium.ConstantProperty(heightInMeters + 1);
                entity.polygon.extrudedHeightReference = Cesium.HeightReference.RELATIVE_TO_GROUND;
            } else if (entity.position) {
                const pointHeight = getPropertyValue(entity, ['Building Height', 'Height', 'height', 'HEIGHT', 'building_height']) || 15;
                const currentPos = entity.position.getValue(Cesium.JulianDate.now());
                const cartographic = Cesium.Cartographic.fromCartesian(currentPos);
                const newPosition = Cesium.Cartesian3.fromRadians(
                    cartographic.longitude,
                    cartographic.latitude,
                    Number(pointHeight)
                );
                entity.position = new Cesium.ConstantPositionProperty(newPosition);
                entity.billboard = undefined;
                entity.model = {
                    uri: './hydroponic_tower.glb',
                    scale: 1.0,
                    minimumPixelSize: 32,
                    heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND
                };
                if (!entity.properties) entity.properties = new Cesium.PropertyBag();
                entity.properties.addProperty('type', 'Hydroponic Garden');
                entity.properties.addProperty('buildingHeight', pointHeight + ' m');
                entity.properties.addProperty('capacity', Math.floor(Math.random() * (200 - 50 + 1)) + 50 + ' plants');
                entity.properties.addProperty('cropType', ['Lettuce','Tomatoes','Herbs','Peppers'].join(', '));
                entity.properties.addProperty('waterUsage', 'Low - Recycled System');
            }
        });
        
        gardensDataSource.show = true;
    })
    .catch((e) => {
        console.warn("Gardens.geojson not available:", e.message);
    });

// Toggle suitable buildings
function toggleSuitableBuildings(show) {
    if (!show) {
        if (suitableBuildingsDataSource) suitableBuildingsDataSource.show = false;
        if (buildingsDataSource) buildingsDataSource.show = true;
        return Promise.resolve(true);
    }
    if (suitableBuildingsDataSource) {
        suitableBuildingsDataSource.show = true;
        if (buildingsDataSource) buildingsDataSource.show = false;
        return Promise.resolve(true);
    }
    return Cesium.GeoJsonDataSource.load("Suitable_Buildings.geojson").then((ds) => {
        suitableBuildingsDataSource = ds;
        viewer.dataSources.add(ds);
        ds.entities.values.forEach(ent => {
            if (ent.polygon) {
                ent.polygon.material = Cesium.Color.LIME;
                ent.polygon.outline = true;
                ent.polygon.outlineColor = Cesium.Color.BLACK;
                
                // ADD HEIGHT PROPERTY - this was missing!
                const height = getPropertyValue(ent, ['Building Height','Height','height','HEIGHT']) || 10;
                ent.polygon.extrudedHeight = new Cesium.ConstantProperty(Number(height));
                ent.polygon.heightReference = Cesium.HeightReference.CLAMP_TO_GROUND;
                ent.polygon.extrudedHeightReference = Cesium.HeightReference.RELATIVE_TO_GROUND;
            }
        });
        if (buildingsDataSource) buildingsDataSource.show = false;
        return true;
    }).catch((err) => {
        console.warn("Suitable_Buildings.geojson not found", err);
        return false;
    });
}

// Setup button event listeners (run after DOM is loaded)
document.addEventListener('DOMContentLoaded', () => {
    // Paths button
    const togglePathsBtn = document.getElementById('togglePaths');
    if (togglePathsBtn) {
        togglePathsBtn.addEventListener('click', () => {
            const isActive = togglePathsBtn.classList.toggle('active');
            if (pathDataSource) pathDataSource.show = isActive;
        });
    }

    // Suitable buildings button
    const suitableBtn = document.getElementById('toggleSuitable');
    if (suitableBtn) {
        suitableBtn.addEventListener('click', () => {
            const willShow = !suitableBtn.classList.contains('active');
            toggleSuitableBuildings(willShow).then(success => {
                if (success) {
                    suitableBtn.classList.toggle('active', willShow);
                } else {
                    suitableBtn.classList.remove('active');
                    alert('Failed to load Suitable_Buildings.geojson');
                }
            });
        });
    }

    // Gardens button
    const gardensBtn = document.getElementById('toggleGardens');
    if (gardensBtn) {
        gardensBtn.classList.add('active');
        gardensBtn.addEventListener('click', () => {
            const isActive = gardensBtn.classList.toggle('active');
            if (gardensDataSource) {
                gardensDataSource.show = isActive;
            }
        });
    }

    // Legend toggle button
    const toggleLegendBtn = document.getElementById('toggleLegend');
    const legend = document.getElementById('legend');
    if (toggleLegendBtn && legend) {
        toggleLegendBtn.addEventListener('click', () => {
            legend.style.display = legend.style.display === 'none' ? 'block' : 'none';
        });
    }
});

// Click handler
const popup = document.getElementById('featurePopup');

// Helper function to generate seasonal produce data based on roof area
function generateSeasonalProduceData(roofArea, possibleGardens) {
    // Base production per garden per season (kg)
    const baseProduction = {
        'Lettuce': { spring: 25, summer: 20, autumn: 22, winter: 15 },
        'Tomatoes': { spring: 30, summer: 40, autumn: 25, winter: 10 },
        'Spinach': { spring: 20, summer: 15, autumn: 25, winter: 20 },
        'Potatoes': { spring: 35, summer: 30, autumn: 40, winter: 25 },
        'Carrots': { spring: 28, summer: 25, autumn: 35, winter: 22 },
        'Peppers': { spring: 20, summer: 35, autumn: 18, winter: 8 }
    };

    const data = {};
    for (const [crop, seasons] of Object.entries(baseProduction)) {
        data[crop] = {};
        for (const [season, base] of Object.entries(seasons)) {
            data[crop][season] = Math.round(base * possibleGardens);
        }
    }
    return data;
}

// Function to create seasonal line chart HTML
function createSeasonalChart(produceData) {
    const seasons = ['spring', 'summer', 'autumn', 'winter'];
    const seasonLabels = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };
    const crops = Object.keys(produceData);
    const colors = {
        'Lettuce': '#90EE90',
        'Tomatoes': '#FF6347',
        'Spinach': '#228B22',
        'Potatoes': '#D2691E',
        'Carrots': '#FF8C00',
        'Peppers': '#FFD700'
    };

    // Calculate max value for scaling
    let maxValue = 0;
    for (const crop of crops) {
        for (const season of seasons) {
            maxValue = Math.max(maxValue, produceData[crop][season]);
        }
    }

    // Add padding to max value for better visualization
    maxValue = Math.ceil(maxValue * 1.1);

    // Create chart HTML
    let chartHTML = '<div style="margin-top: 10px; padding: 10px; background: #f9f9f9; border-radius: 4px;">';
    chartHTML += '<h4 style="margin: 0 0 10px 0; text-align: center;">Seasonal Agricultural Produce (kg)</h4>';
    
    // Chart container with grid
    const chartWidth = 500;
    const chartHeight = 250;
    const paddingLeft = 50;
    const paddingRight = 20;
    const paddingTop = 20;
    const paddingBottom = 40;
    const plotWidth = chartWidth - paddingLeft - paddingRight;
    const plotHeight = chartHeight - paddingTop - paddingBottom;

    chartHTML += `<svg width="${chartWidth}" height="${chartHeight}" style="background: white; border: 1px solid #ddd; border-radius: 4px;">`;
    
    // Draw grid lines and y-axis labels
    const gridLines = 5;
    for (let i = 0; i <= gridLines; i++) {
        const y = paddingTop + (plotHeight / gridLines) * i;
        const value = Math.round(maxValue * (1 - i / gridLines));
        
        // Horizontal grid line
        chartHTML += `<line x1="${paddingLeft}" y1="${y}" x2="${chartWidth - paddingRight}" y2="${y}" stroke="#e0e0e0" stroke-width="1"/>`;
        
        // Y-axis label
        chartHTML += `<text x="${paddingLeft - 10}" y="${y + 4}" text-anchor="end" font-size="11" fill="#666">${value}</text>`;
    }

    // Draw x-axis
    chartHTML += `<line x1="${paddingLeft}" y1="${chartHeight - paddingBottom}" x2="${chartWidth - paddingRight}" y2="${chartHeight - paddingBottom}" stroke="#333" stroke-width="2"/>`;
    
    // Draw y-axis
    chartHTML += `<line x1="${paddingLeft}" y1="${paddingTop}" x2="${paddingLeft}" y2="${chartHeight - paddingBottom}" stroke="#333" stroke-width="2"/>`;

    // X-axis labels (seasons)
    const seasonSpacing = plotWidth / (seasons.length - 1);
    seasons.forEach((season, index) => {
        const x = paddingLeft + seasonSpacing * index;
        chartHTML += `<text x="${x}" y="${chartHeight - paddingBottom + 20}" text-anchor="middle" font-size="12" font-weight="bold" fill="#333">${seasonLabels[season]}</text>`;
        
        // Tick marks
        chartHTML += `<line x1="${x}" y1="${chartHeight - paddingBottom}" x2="${x}" y2="${chartHeight - paddingBottom + 5}" stroke="#333" stroke-width="2"/>`;
    });

    // Draw lines for each crop
    for (const crop of crops) {
        const color = colors[crop];
        let pathData = '';
        const points = [];

        seasons.forEach((season, index) => {
            const x = paddingLeft + seasonSpacing * index;
            const value = produceData[crop][season];
            const y = paddingTop + plotHeight - (value / maxValue) * plotHeight;
            
            points.push({ x, y, value, season });
            
            if (index === 0) {
                pathData += `M ${x} ${y}`;
            } else {
                pathData += ` L ${x} ${y}`;
            }
        });

        // Draw line
        chartHTML += `<path d="${pathData}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round"/>`;

        // Draw points and values
        points.forEach(point => {
            // Circle marker
            chartHTML += `<circle cx="${point.x}" cy="${point.y}" r="5" fill="${color}" stroke="white" stroke-width="2"/>`;
            
            // Value label
            chartHTML += `<text x="${point.x}" y="${point.y - 10}" text-anchor="middle" font-size="10" font-weight="bold" fill="#333">${point.value}</text>`;
        });
    }

    // Y-axis label
    chartHTML += `<text x="15" y="${chartHeight / 2}" text-anchor="middle" font-size="12" font-weight="bold" fill="#333" transform="rotate(-90 15 ${chartHeight / 2})">Production (kg)</text>`;

    chartHTML += '</svg>';
    
    // Legend
    chartHTML += '<div style="display: flex; flex-wrap: wrap; gap: 15px; justify-content: center; padding: 10px; margin-top: 10px;">';
    for (const crop of crops) {
        chartHTML += `<div style="display: flex; align-items: center; gap: 5px;">`;
        chartHTML += `<svg width="30" height="3"><line x1="0" y1="1.5" x2="30" y2="1.5" stroke="${colors[crop]}" stroke-width="3"/></svg>`;
        chartHTML += `<span style="font-size: 12px; font-weight: 500;">${crop}</span>`;
        chartHTML += '</div>';
    }
    chartHTML += '</div>';
    
    // Summary statistics
    chartHTML += '<div style="margin-top: 10px; padding: 10px; background: white; border: 1px solid #ddd; border-radius: 4px; font-size: 11px;">';
    chartHTML += '<strong style="font-size: 12px;">Annual Production Summary:</strong><br><br>';
    
    let summaryHTML = '<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">';
    for (const crop of crops) {
        const annual = seasons.reduce((sum, season) => sum + produceData[crop][season], 0);
        summaryHTML += `<div><strong>${crop}:</strong> ${annual} kg/year</div>`;
    }
    summaryHTML += '</div>';
    chartHTML += summaryHTML;
    
    const totalAnnual = crops.reduce((sum, crop) => 
        sum + seasons.reduce((s, season) => s + produceData[crop][season], 0), 0
    );
    chartHTML += `<div style="margin-top: 10px; padding-top: 8px; border-top: 2px solid #ddd;"><strong style="font-size: 13px;">Total Annual Production: ${totalAnnual} kg</strong></div>`;
    chartHTML += '</div>';
    
    chartHTML += '</div>';
    
    return chartHTML;
}

// Helper function to generate aggregated seasonal produce data
function generateAggregatedSeasonalData(possibleGardens) {
    // Total production per season across all crops (kg)
    const baseProductionPerGarden = {
        spring: 158,  // Sum of all crops in spring
        summer: 165,  // Sum of all crops in summer
        autumn: 165,  // Sum of all crops in autumn
        winter: 100   // Sum of all crops in winter
    };

    const data = {};
    for (const [season, base] of Object.entries(baseProductionPerGarden)) {
        data[season] = Math.round(base * possibleGardens);
    }
    return data;
}

// Function to create compact seasonal chart (total produce only)
function createCompactSeasonalChart(seasonalData) {
    const seasons = ['spring', 'summer', 'autumn', 'winter'];
    const seasonLabels = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };
    
    // Calculate max value for scaling
    let maxValue = Math.max(...Object.values(seasonalData));
    maxValue = Math.ceil(maxValue * 1.15);

    // Chart dimensions - compact size
    const chartWidth = 380;
    const chartHeight = 180;
    const paddingLeft = 50;
    const paddingRight = 20;
    const paddingTop = 15;
    const paddingBottom = 35;
    const plotWidth = chartWidth - paddingLeft - paddingRight;
    const plotHeight = chartHeight - paddingTop - paddingBottom;

    let chartHTML = '<div style="margin-top: 8px; padding: 8px; background: #f9f9f9; border-radius: 4px;">';
    chartHTML += '<div style="font-weight: 600; font-size: 13px; margin-bottom: 8px; text-align: center; color: #555;">Total Seasonal Produce (kg)</div>';
    
    chartHTML += `<svg width="${chartWidth}" height="${chartHeight}" style="background: white; border: 1px solid #ddd; border-radius: 4px;">`;
    
    // Draw grid lines and y-axis labels
    const gridLines = 4;
    for (let i = 0; i <= gridLines; i++) {
        const y = paddingTop + (plotHeight / gridLines) * i;
        const value = Math.round(maxValue * (1 - i / gridLines));
        
        chartHTML += `<line x1="${paddingLeft}" y1="${y}" x2="${chartWidth - paddingRight}" y2="${y}" stroke="#e8e8e8" stroke-width="1"/>`;
        chartHTML += `<text x="${paddingLeft - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="#666">${value}</text>`;
    }

    // Draw axes
    chartHTML += `<line x1="${paddingLeft}" y1="${chartHeight - paddingBottom}" x2="${chartWidth - paddingRight}" y2="${chartHeight - paddingBottom}" stroke="#333" stroke-width="2"/>`;
    chartHTML += `<line x1="${paddingLeft}" y1="${paddingTop}" x2="${paddingLeft}" y2="${chartHeight - paddingBottom}" stroke="#333" stroke-width="2"/>`;

    // Calculate spacing with offset from edges
    const edgeOffset = 30; // Offset from left and right edges
    const usableWidth = plotWidth - (edgeOffset * 2);
    const seasonSpacing = usableWidth / (seasons.length - 1);
    
    let pathData = '';
    const points = [];

    seasons.forEach((season, index) => {
        const x = paddingLeft + edgeOffset + (seasonSpacing * index);
        const value = seasonalData[season];
        const y = paddingTop + plotHeight - (value / maxValue) * plotHeight;
        
        points.push({ x, y, value });
        
        if (index === 0) {
            pathData += `M ${x} ${y}`;
        } else {
            pathData += ` L ${x} ${y}`;
        }
        
        // Season label below the x-axis
        chartHTML += `<text x="${x}" y="${chartHeight - paddingBottom + 18}" text-anchor="middle" font-size="11" font-weight="600" fill="#333">${seasonLabels[season]}</text>`;
        
        // Tick mark at data point
        chartHTML += `<line x1="${x}" y1="${chartHeight - paddingBottom}" x2="${x}" y2="${chartHeight - paddingBottom + 4}" stroke="#333" stroke-width="2"/>`;
    });

    // Draw gradient fill under the line
    const gradientId = 'gradient-' + Date.now();
    chartHTML += `<defs>
        <linearGradient id="${gradientId}" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" style="stop-color:#4CAF50;stop-opacity:0.4" />
            <stop offset="100%" style="stop-color:#4CAF50;stop-opacity:0.05" />
        </linearGradient>
    </defs>`;
    
    // Create fill path from first point to last point, then down to baseline
    const firstPoint = points[0];
    const lastPoint = points[points.length - 1];
    const fillPath = pathData + ` L ${lastPoint.x} ${chartHeight - paddingBottom} L ${firstPoint.x} ${chartHeight - paddingBottom} Z`;
    chartHTML += `<path d="${fillPath}" fill="url(#${gradientId})"/>`;
    
    // Draw main line
    chartHTML += `<path d="${pathData}" fill="none" stroke="#4CAF50" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;

    // Draw points with values
    points.forEach(point => {
        chartHTML += `<circle cx="${point.x}" cy="${point.y}" r="5" fill="#4CAF50" stroke="white" stroke-width="2"/>`;
        chartHTML += `<text x="${point.x}" y="${point.y - 10}" text-anchor="middle" font-size="10" font-weight="bold" fill="#333">${point.value}</text>`;
    });

    // Y-axis label
    chartHTML += `<text x="12" y="${chartHeight / 2}" text-anchor="middle" font-size="11" font-weight="600" fill="#555" transform="rotate(-90 12 ${chartHeight / 2})">Production (kg)</text>`;

    chartHTML += '</svg>';
    
    // Total annual production
    const totalAnnual = Object.values(seasonalData).reduce((sum, val) => sum + val, 0);
    chartHTML += `<div style="margin-top: 8px; padding: 6px; background: white; border: 1px solid #ddd; border-radius: 4px; text-align: center; font-size: 12px;">
        <strong>Annual Total: ${totalAnnual} kg</strong>
    </div>`;
    
    chartHTML += '</div>';
    
    return chartHTML;
}

// Helper to determine feature type and get appropriate heading
function getFeatureTypeAndHeading(entity, isSuitable) {
    // Check for hydroponic/garden
    if (entity.model && entity.model.uri && entity.model.uri.getValue) {
        const uri = entity.model.uri.getValue();
        if (uri.includes('hydroponic')) {
            return { type: 'hydroponic', heading: 'Hydroponics' };
        }
        if (uri.includes('compost') || uri.includes('bin')) {
            return { type: 'compost', heading: 'Compost Bin' };
        }
        if (uri.includes('Market') || uri.includes('stall') || uri.includes('Stand')) {
            return { type: 'stall', heading: 'Food Stall' };
        }
    }
    
    // Check for gardens datasource
    if (gardensDataSource && gardensDataSource.entities.values.includes(entity)) {
        return { type: 'garden', heading: 'Hydroponics' };
    }
    
    // Suitable building
    if (isSuitable) {
        return { type: 'suitable', heading: 'Suitable Building' };
    }
    
    // Regular building
    if (entity.polygon) {
        return { type: 'building', heading: 'Building' };
    }
    
    return { type: 'feature', heading: 'Feature Information' };
}

// Replace the existing click handler with this compact version
viewer.screenSpaceEventHandler.setInputAction(function(click) {
    const pickedObject = viewer.scene.pick(click.position);
    const entity = pickedObject?.id;

    if (selectedBuilding && selectedBuilding.polygon) {
        selectedBuilding.polygon.material = previousMaterial || Cesium.Color.PINK;
    }

    if (!Cesium.defined(entity)) {
        selectedBuilding = null;
        previousMaterial = null;
        if (popup) popup.style.display = 'none';
        return;
    }

    if (entity.polygon) {
        selectedBuilding = entity;
        previousMaterial = entity.polygon.material;
        entity.polygon.material = Cesium.Color.CYAN;
        viewer.flyTo(entity, {
            duration: 1.2,
            offset: new Cesium.HeadingPitchRange(0.0, Cesium.Math.toRadians(-35), 150)
        });
    } else if (entity.model) {
        viewer.flyTo(entity, {
            duration: 1.2,
            offset: new Cesium.HeadingPitchRange(0.0, Cesium.Math.toRadians(-45), 50)
        });
    }

    // Get properties
    let props = {};
    if (entity.properties) {
        if (typeof entity.properties.getValue === 'function') {
            props = entity.properties.getValue(Cesium.JulianDate.now()) || {};
        } else if (Array.isArray(entity.properties._propertyNames)) {
            for (const n of entity.properties._propertyNames) {
                const p = entity.properties[n];
                props[n] = (p && typeof p.getValue === 'function') ? p.getValue(Cesium.JulianDate.now()) : p;
            }
        }
    }

    // Determine if suitable building
    let isSuitable = false;
    try {
        if (suitableBuildingsDataSource && suitableBuildingsDataSource.entities) {
            isSuitable = suitableBuildingsDataSource.entities.values.includes(entity);
        }
    } catch (e) { isSuitable = false; }

    // Get feature type and heading
    const { type, heading } = getFeatureTypeAndHeading(entity, isSuitable);

    // Calculate roof area and gardens for suitable buildings
    let roofAreaVal, possibleGardensVal;
    if (isSuitable && entity.polygon && entity.polygon.hierarchy) {
        roofAreaVal = props.roofArea_m2 || props.roofArea;
        possibleGardensVal = props.possibleGardens;

        if (!possibleGardensVal && entity.polygon.hierarchy) {
            try {
                const hierarchy = entity.polygon.hierarchy.getValue();
                const positions = hierarchy.positions || [];
                const area = computePolygonAreaMetersFromPositions(positions);
                roofAreaVal = Math.round(area);
                possibleGardensVal = Math.floor(area / 20);
            } catch (e) {}
        }
    }

    // Build compact popup content
    let content = `<div style="padding: 12px; min-width: 280px; max-width: 420px;">`;
    content += `<h3 style="margin: 0 0 10px 0; color: #0078d4; font-size: 16px; border-bottom: 2px solid #0078d4; padding-bottom: 6px;">${heading}</h3>`;

    // Show essential properties only (filter out technical fields)
    const excludedKeys = new Set(['Maxmax', 'Minimummin', 'Area', 'possibleGardens', 'possible_gardens', 'roofArea_m2', 'roofArea', 'Roof Area', 'roof_area', 'buildingHeight', 'type', 'unitNumber', 'totalUnitsOnRoof']);
    const shownProps = [];
    
    for (const key in props) {
        if (!Object.prototype.hasOwnProperty.call(props, key)) continue;
        if (excludedKeys.has(key)) continue;
        const low = String(key).toLowerCase();
        if (low.includes('_min') || low.includes('_max')) continue;
        const val = props[key];
        if (val === undefined || val === null) continue;
        shownProps.push({ key, val });
    }

    // Show max 4 properties for compactness
    shownProps.slice(0, 4).forEach(({ key, val }) => {
        content += `<div style="margin: 5px 0; font-size: 13px;"><strong>${key}:</strong> ${val}</div>`;
    });

    // Special handling for suitable buildings with chart
    if (type === 'suitable' && possibleGardensVal > 0) {
        content += `<div style="margin: 8px 0 5px 0; font-size: 13px;"><strong>Roof Area:</strong> ${roofAreaVal} m²</div>`;
        content += `<div style="margin: 5px 0; font-size: 13px;"><strong>Garden Capacity:</strong> ${possibleGardensVal} units</div>`;
        
        const seasonalData = generateAggregatedSeasonalData(possibleGardensVal);
        content += createCompactSeasonalChart(seasonalData);
        
        // Add building-specific audio controls with actual building name
        const buildingInfo = getSuitableBuildingIndex(entity);
        if (buildingInfo) {
            content += createAudioControls('suitable', buildingInfo);
        }
    }
    // Hydroponic features
    else if (type === 'hydroponic' || type === 'garden') {
        if (props.capacity) content += `<div style="margin: 5px 0; font-size: 13px;"><strong>Capacity:</strong> ${props.capacity}</div>`;
        if (props.cropType) content += `<div style="margin: 5px 0; font-size: 13px;"><strong>Crops:</strong> ${props.cropType}</div>`;
        content += createAudioControls('garden');
    }
    // Compost bins
    else if (type === 'compost') {
        content += createAudioControls('compost');
    }
    // Food stalls - ADD THIS SECTION
    else if (type === 'stall') {
        content += createAudioControls('foodstall');
    }

    content += '</div>';

    if (popup) {
        popup.style.width = 'auto';
        popup.style.height = 'auto';
        popup.style.maxWidth = '450px';
        popup.style.overflow = 'visible';
        
        popup.innerHTML = content;
        popup.style.display = 'block';
        
        // ADD THIS:
        setupAudioListeners();
        
        requestAnimationFrame(() => {
            const popupRect = popup.getBoundingClientRect();
            const viewportWidth = window.innerWidth;
            const viewportHeight = window.innerHeight;
            
            let left = click.position.x + 15;
            let top = click.position.y + 15;
            
            if (left + popupRect.width + 20 > viewportWidth) {
                left = click.position.x - popupRect.width - 15;
            }
            if (top + popupRect.height + 20 > viewportHeight) {
                top = click.position.y - popupRect.height - 15;
            }
            
            left = Math.max(10, left);
            top = Math.max(10, top);
            
            popup.style.left = left + 'px';
            popup.style.top = top + 'px';
            popup.style.transform = 'none';
        });
    }
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);

// Function to calculate how many hydroponic units fit on a roof
function calculateHydroponicPlacements(polygon, buildingHeight) {
    const positions = polygon.hierarchy.getValue().positions;
    
    // Calculate roof area using shoelace formula
    let area = 0;
    for (let i = 0; i < positions.length; i++) {
        const j = (i + 1) % positions.length;
        const cart1 = Cesium.Cartographic.fromCartesian(positions[i]);
        const cart2 = Cesium.Cartographic.fromCartesian(positions[j]);
        area += cart1.longitude * cart2.latitude - cart2.longitude * cart1.latitude;
    }
    area = Math.abs(area) * 6371000 * 6371000 / 2; // Area in square meters
    
    // Each hydroponic unit needs approximately 4 square meters (2m x 2m)
    const unitArea = 4;
    const maxUnits = Math.floor(area / unitArea);
    
    // Calculate grid placement points on the roof
    const placements = [];
    if (maxUnits > 0) {
        // Get bounding rectangle of the polygon
        const cartographics = positions.map(pos => Cesium.Cartographic.fromCartesian(pos));
        const lons = cartographics.map(c => c.longitude);
        const lats = cartographics.map(c => c.latitude);
        
        const minLon = Math.min(...lons);
        const maxLon = Math.max(...lons);
        const minLat = Math.min(...lats);
        const maxLat = Math.max(...lats);
        
        // Calculate grid dimensions
        const lonRange = maxLon - minLon;
        const latRange = maxLat - minLat;
        const aspectRatio = lonRange / latRange;
        
        // Determine grid size
        let cols = Math.ceil(Math.sqrt(maxUnits * aspectRatio));
        let rows = Math.ceil(maxUnits / cols);
        
        // Spacing between units
        const lonStep = lonRange / (cols + 1);
        const latStep = latRange / (rows + 1);
        
        // Generate grid points
        for (let row = 1; row <= rows; row++) {
            for (let col = 1; col <= cols; col++) {
                if (row * col <= maxUnits) {
                    const lon = minLon + col * lonStep;
                    const lat = minLat + row * latStep;
                    const cartesian = Cesium.Cartesian3.fromRadians(lon, lat, 0);
                    placements.push(cartesian);
                }
            }
        }
    }
    
    return {
        maxUnits: maxUnits,
        placements: placements
    };
}

// Compute polygon area in square meters from positions
function computePolygonAreaMetersFromPositions(positions) {
    if (!positions || positions.length < 3) return 0;
    
    let area = 0;
    for (let i = 0; i < positions.length; i++) {
        const j = (i + 1) % positions.length;
        const cart1 = Cesium.Cartographic.fromCartesian(positions[i]);
        const cart2 = Cesium.Cartographic.fromCartesian(positions[j]);
        area += cart1.longitude * cart2.latitude - cart2.longitude * cart1.latitude;
    }
    area = Math.abs(area) * 6371000 * 6371000 / 2; // Area in square meters
    
    return area;
}

// Update suitable buildings on slider change
const slider = document.getElementById('heightSlider');
if (slider) {
    slider.addEventListener('input', () => {
        const value = parseInt(slider.value, 10);
        const minHeight = value;
        const maxHeight = value + 5;
        
        const updateEntityHeight = (entity) => {
            if (entity.polygon) {
                const originalMaterial = entity.polygon.material;
                entity.polygon.material = Cesium.Color.YELLOW.withAlpha(0.5);
                
                const height = getPropertyValue(entity, ['Building Height','Height','height','HEIGHT']) || 10;
                const newHeight = Math.max(minHeight, Math.min(maxHeight, Number(height)));
                entity.polygon.extrudedHeight = new Cesium.ConstantProperty(newHeight);
                entity.polygon.heightReference = Cesium.HeightReference.CLAMP_TO_GROUND;
                entity.polygon.extrudedHeightReference = Cesium.HeightReference.RELATIVE_TO_GROUND;
                
                // Reset material after 1 second
                setTimeout(() => {
                    if (entity.polygon) {
                        entity.polygon.material = originalMaterial;
                    }
                }, 1000);
            }
        };
        
        // Update all visible entities in suitableBuildingsDataSource
        if (suitableBuildingsDataSource && suitableBuildingsDataSource.entities) {
            suitableBuildingsDataSource.entities.values.forEach(updateEntityHeight);
        }
        
        // Also update the currently selected building, if any
        if (selectedBuilding) {
            updateEntityHeight(selectedBuilding);
        }
    });
}

// Resize observer to update building heights on window resize
const resizeObserver = new ResizeObserver(() => {
    const height = parseInt(slider.value, 10);
    const minHeight = height;
    const maxHeight = height + 5;
    
    const updateEntityHeight = (entity) => {
        if (entity.polygon) {
            const originalMaterial = entity.polygon.material;
            entity.polygon.material = Cesium.Color.YELLOW.withAlpha(0.5);
            
            const height = getPropertyValue(entity, ['Building Height','Height','height','HEIGHT']) || 10;
            const newHeight = Math.max(minHeight, Math.min(maxHeight, Number(height)));
            entity.polygon.extrudedHeight = new Cesium.ConstantProperty(newHeight);
            entity.polygon.heightReference = Cesium.HeightReference.CLAMP_TO_GROUND;
            entity.polygon.extrudedHeightReference = Cesium.HeightReference.RELATIVE_TO_GROUND;
            
            // Reset material after 1 second
            setTimeout(() => {
                if (entity.polygon) {
                    entity.polygon.material = originalMaterial;
                }
            }, 1000);
        }
    };
    
    // Update all visible entities in suitableBuildingsDataSource
    if (suitableBuildingsDataSource && suitableBuildingsDataSource.entities) {
        suitableBuildingsDataSource.entities.values.forEach(updateEntityHeight);
    }
    
    // Also update the currently selected building, if any
    if (selectedBuilding) {
        updateEntityHeight(selectedBuilding);
    }
});

// Observe the container of the 3D scene
const cesiumContainer = document.getElementById('cesiumContainer');
if (cesiumContainer) {
    resizeObserver.observe(cesiumContainer);
}

// Cleanup observer on unload
window.addEventListener('unload', () => {
    resizeObserver.disconnect();
});

// ==================== AUDIO CONTROLS START ====================

// Global audio player reference
let currentAudio = null;

// Audio file mapping for different features
const audioFiles = {
    compost: './audio/compostBin.unknown',
    garden: './audio/Hydroponics.opus',
    foodstall: './audio/foodStall.unknown',
    suitable_1: './audio/Merensky.opus',  // Merensky
    suitable_2: './audio/Music_Building.opus',  // Music Building
    suitable_3: './audio/SSC2.opus',  // SSC 2
    suitable_4: './audio/Boukunde.opus',  // Boukunde
    suitable_5: './audio/Visual_Arts.opus',  // Visual Arts
    suitable_6: './audio/ComunicationPathology.opus',  // Communication Pathology
    suitable_7: './audio/Geography.opus'   // Geography Building
};

// Function to play audio
function playAudio(audioFile, statusDiv, playBtn, stopBtn) {
    if (currentAudio) {
        currentAudio.pause();
        currentAudio.currentTime = 0;
    }
    
    currentAudio = new Audio(audioFile);
    
    playBtn.disabled = true;
    playBtn.style.opacity = '0.5';
    playBtn.style.cursor = 'not-allowed';
    stopBtn.disabled = false;
    stopBtn.style.opacity = '1';
    stopBtn.style.cursor = 'pointer';
    statusDiv.textContent = 'Playing...';
    statusDiv.style.color = '#4CAF50';
    
    currentAudio.play().catch(err => {
        console.error('Audio playback failed:', err);
        statusDiv.textContent = 'Audio file not found';
        statusDiv.style.color = '#f44336';
        playBtn.disabled = false;
        playBtn.style.opacity = '1';
        playBtn.style.cursor = 'pointer';
        stopBtn.disabled = true;
        stopBtn.style.opacity = '0.5';
        stopBtn.style.cursor = 'not-allowed';
    });
    
    currentAudio.onended = () => {
        statusDiv.textContent = 'Audio completed';
        statusDiv.style.color = '#666';
        playBtn.disabled = false;
        playBtn.style.opacity = '1';
        playBtn.style.cursor = 'pointer';
        stopBtn.disabled = true;
        stopBtn.style.opacity = '0.5';
        stopBtn.style.cursor = 'not-allowed';
        currentAudio = null;
    };
}

// Function to stop audio
function stopAudio(statusDiv, playBtn, stopBtn) {
    if (currentAudio) {
        currentAudio.pause();
        currentAudio.currentTime = 0;
        currentAudio = null;
    }
    
    statusDiv.textContent = '';
    playBtn.disabled = false;
    playBtn.style.opacity = '1';
    playBtn.style.cursor = 'pointer';
    stopBtn.disabled = true;
    stopBtn.style.opacity = '0.5';
    stopBtn.style.cursor = 'not-allowed';
}

// Function to create audio controls HTML
function createAudioControls(audioType, buildingInfo = null) {
    let audioFile = '';
    
    if (audioType === 'compost') {
        audioFile = audioFiles.compost;
    } else if (audioType === 'garden') {
        audioFile = audioFiles.garden;
    } else if (audioType === 'foodstall') {
        audioFile = audioFiles.foodstall;
    } else if (audioType === 'suitable' && buildingInfo !== null) {
        audioFile = audioFiles[`suitable_${buildingInfo.index}`];
    }
    
    if (!audioFile) return '';
    
    const controlsId = `audio-controls-${Date.now()}`;
    
    let html = '';
    
    // Remove the building name banner section - no banner for suitable buildings
    
    html += '<div style="margin-top: 12px; padding: 10px; background: #f0f0f0; border-radius: 4px; border: 1px solid #ccc;">';
    
    // Audio description text
    if (audioType === 'suitable') {
        html += '<div style="text-align: center; font-size: 11px; color: #555; margin-bottom: 8px;">🎧 Listen to building details</div>';
    } else if (audioType === 'garden') {
        html += '<div style="text-align: center; font-size: 11px; color: #555; margin-bottom: 8px;">🎧 Learn about hydroponics</div>';
    } else if (audioType === 'compost') {
        html += '<div style="text-align: center; font-size: 11px; color: #555; margin-bottom: 8px;">🎧 Composting information</div>';
    } else if (audioType === 'foodstall') {
        html += '<div style="text-align: center; font-size: 11px; color: #555; margin-bottom: 8px;">🎧 Food stall overview</div>';
    }

    

    html += '<div style="display: flex; align-items: center; gap: 10px; justify-content: center;">';
    html += `<button class="audio-play-btn" data-audio="${audioFile}" data-controls="${controlsId}" style="padding: 8px 16px; background: #4CAF50; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 13px; font-weight: 600; display: flex; align-items: center; gap: 5px; transition: all 0.2s;">`;
    html += '<svg width="16" height="16" viewBox="0 0 24 24" fill="white"><path d="M8 5v14l11-7z"/></svg>';
    html += 'Play Audio';
    html += '</button>';
    html += `<button class="audio-stop-btn" data-controls="${controlsId}" style="padding: 8px 16px; background: #f44336; color: white; border: none; border-radius: 4px; cursor: not-allowed; font-size: 13px; font-weight: 600; display: flex; align-items: center; gap: 5px; opacity: 0.5; transition: all 0.2s;" disabled>`;
    html += '<svg width="16" height="16" viewBox="0 0 24 24" fill="white"><rect x="6" y="6" width="12" height="12"/></svg>';
    html += 'Stop Audio';
    html += '</button>';
    html += '</div>';
    html += `<div class="audio-status" data-controls="${controlsId}" style="text-align: center; margin-top: 6px; font-size: 11px; color: #666;"></div>`;
    html += '</div>';
    
    return html;
}

// Function to setup audio button listeners
function setupAudioListeners() {
    const playButtons = document.querySelectorAll('.audio-play-btn');
    const stopButtons = document.querySelectorAll('.audio-stop-btn');
    
    playButtons.forEach(playBtn => {
        const audioFile = playBtn.getAttribute('data-audio');
        const controlsId = playBtn.getAttribute('data-controls');
        const stopBtn = document.querySelector(`.audio-stop-btn[data-controls="${controlsId}"]`);
        const statusDiv = document.querySelector(`.audio-status[data-controls="${controlsId}"]`);
        
        playBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            playAudio(audioFile, statusDiv, playBtn, stopBtn);
        });
    });
    
    stopButtons.forEach(stopBtn => {
        const controlsId = stopBtn.getAttribute('data-controls');
        const playBtn = document.querySelector(`.audio-play-btn[data-controls="${controlsId}"]`);
        const statusDiv = document.querySelector(`.audio-status[data-controls="${controlsId}"]`);
        
        stopBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            stopAudio(statusDiv, playBtn, stopBtn);
        });
    });
}

// Function to get suitable building index and name from the actual entity
function getSuitableBuildingIndex(entity) {
    if (!suitableBuildingsDataSource || !suitableBuildingsDataSource.entities) return null;
    
    // Try to get the building name from entity properties
    let buildingName = null;
    if (entity.properties) {
        if (typeof entity.properties.getValue === 'function') {
            const props = entity.properties.getValue(Cesium.JulianDate.now());
            buildingName = props.Name || props.name || props.NAME;
        } else if (entity.properties.Name) {
            buildingName = typeof entity.properties.Name.getValue === 'function' 
                ? entity.properties.Name.getValue(Cesium.JulianDate.now())
                : entity.properties.Name;
        }
    }
    
    // Get index from entities array
    const entities = suitableBuildingsDataSource.entities.values;
    const index = entities.indexOf(entity);
    
    // Map specific buildings to audio files (first 7 buildings from the GeoJSON)
    // Based on Suitable_Buildings.geojson order:
    const audioMappings = {
        'Merensky': { index: 1, name: 'Merensky Building' },
        'Music Building': { index: 2, name: 'Music Building' },
        'SSC 2': { index: 3, name: 'Student Service Centre 2' },
        'Boukunde': { index: 4, name: 'Boukunde Building' },
        'Visual Arts Building': { index: 5, name: 'Visual Arts Building' },
        'Communication Pathology Building': { index: 6, name: 'Communication Pathology Building' },
        'Geography Building': { index: 7, name: 'Geography Building' }
    };
    
    // Check if this building has audio
    if (buildingName && audioMappings[buildingName]) {
        return audioMappings[buildingName];
    }
    
    // Fallback: use index for first 7 buildings
    if (index >= 0 && index < 7) {
        // Get building name from properties or use generic name
        const displayName = buildingName || `Building ${index + 1}`;
        return {
            index: index + 1,
            name: displayName
        };
    }
    
    return null;
}

// ==================== AUDIO CONTROLS END ====================

