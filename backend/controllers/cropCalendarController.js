const CropCalendar = require("../models/CropCalendar");
const CropActivity = require("../models/CropActivity");
const Crop = require("../models/Crop");
const {
  escapeRegex,
  getCandidateNames,
  generateDynamicCalendar,
  findCuratedPreset
} = require("../utils/cropCalendarHelper");

/**
 * Robustly finds or synthesizes a Crop Calendar for any crop name.
 * Handles vernacular names, parenthetical aliases ("Jowar (Sorghum)"),
 * case differences, and dynamic fallbacks for custom user crops.
 */
async function findOrCreateCropCalendar(cropName) {
  const cleanName = (cropName || "").trim();
  const candidates = getCandidateNames(cleanName);

  // 1. Try finding in MongoDB with regex-escaped case-insensitive query
  try {
    const orConditions = candidates.map(c => ({
      cropName: { $regex: new RegExp("^" + escapeRegex(c) + "$", "i") }
    }));

    let calendar = await CropCalendar.findOne({ $or: orConditions });
    if (calendar) {
      return calendar;
    }
  } catch (dbErr) {
    console.warn("MongoDB lookup error in findOrCreateCropCalendar, falling back to curated preset:", dbErr.message);
  }

  // 2. Try matching against our curated agricultural presets
  const preset = findCuratedPreset(candidates);
  if (preset) {
    const calendarData = {
      ...preset,
      cropName: cleanName // retain user's chosen display name
    };

    // Auto-persist in MongoDB in background if possible
    CropCalendar.create(calendarData).catch(e => {
      // Ignore duplicate key or connection errors
    });

    return calendarData;
  }

  // 3. Fallback: Generate dynamic agronomically sound calendar for custom/unlisted crops
  const dynamicCal = generateDynamicCalendar(cleanName);
  CropCalendar.create(dynamicCal).catch(e => {
    // Ignore duplicate key or connection errors
  });

  return dynamicCal;
}

// ================= GET IDEAL CROP CALENDAR =================

exports.getCropCalendar = async (req, res) => {
  try {
    const rawCropName = decodeURIComponent(req.params.cropName || "");
    const cropName = rawCropName.trim();

    if (!cropName) {
      return res.status(400).json({ message: "Crop name is required" });
    }

    const calendar = await findOrCreateCropCalendar(cropName);
    return res.json(calendar);

  } catch (error) {
    console.error("Error in getCropCalendar:", error);
    // Graceful fallback to avoid breaking frontend
    const fallback = generateDynamicCalendar(req.params.cropName || "Crop");
    return res.json(fallback);
  }
};


// ================= GENERATE SCHEDULE (WITH REGENERATION SYNC) =================

exports.generateSchedule = async (req, res) => {
  try {
    const cropId = req.params.cropId;

    const crop = await Crop.findOne({ _id: cropId, user: req.user.id });
    if (!crop) {
      return res.status(404).json({ message: "Crop not found in your farm records" });
    }

    // Always resolves successfully (via DB, curated preset, or dynamic calendar)
    const calendar = await findOrCreateCropCalendar(crop.cropName);

    const sowingDate = req.body.sowingDate
      ? new Date(req.body.sowingDate)
      : (crop.plantedDate ? new Date(crop.plantedDate) : new Date());

    // Update crop's planted date in sync if provided
    if (req.body.sowingDate) {
      crop.plantedDate = sowingDate;
    }

    // Capture existing activities so we PRESERVE completion progress on regeneration
    const existingActivities = await CropActivity.find({ cropId });
    const completedMap = new Map();
    existingActivities.forEach(act => {
      if (act.status === "completed") {
        const key = `${act.activityType}_${(act.stage || "").trim().toLowerCase()}`;
        completedMap.set(key, act.completedDate || new Date());
      }
    });

    const newActivities = [];

    // 1. Fertilizer Schedule
    if (Array.isArray(calendar.fertilizerSchedule)) {
      calendar.fertilizerSchedule.forEach(stage => {
        const date = new Date(sowingDate);
        date.setDate(date.getDate() + (stage.daysAfterSowing || 0));

        const stageName = stage.stage;
        const key = `fertilizer_${(stageName || "").trim().toLowerCase()}`;
        const isDone = completedMap.has(key);

        newActivities.push({
          user: crop.user,
          cropId,
          activityType: "fertilizer",
          stage: stageName,
          scheduledDate: date,
          status: isDone ? "completed" : "pending",
          completedDate: isDone ? completedMap.get(key) : null
        });
      });
    }

    // 2. Irrigation Schedule
    const irrFreq = Math.max(calendar.irrigationFrequencyDays || 12, 3);
    const harvestDays = Math.max(calendar.harvestAfterDays || 105, 30);

    for (let i = irrFreq; i < harvestDays; i += irrFreq) {
      const irrigationDate = new Date(sowingDate);
      irrigationDate.setDate(irrigationDate.getDate() + i);

      const stageName = `Cycle ${Math.round(i / irrFreq)}`;
      const key = `irrigation_${stageName.trim().toLowerCase()}`;
      const isDone = completedMap.has(key);

      newActivities.push({
        user: crop.user,
        cropId,
        activityType: "irrigation",
        stage: stageName,
        scheduledDate: irrigationDate,
        status: isDone ? "completed" : "pending",
        completedDate: isDone ? completedMap.get(key) : null
      });
    }

    // 3. Pest & Disease Scout Schedule
    const pestDays = calendar.pestCheckAfterDays || 20;
    const pestDate = new Date(sowingDate);
    pestDate.setDate(pestDate.getDate() + pestDays);

    const earlyPestKey = "pest_check_early vegetative scouting";
    const isEarlyPestDone = completedMap.has(earlyPestKey);

    newActivities.push({
      user: crop.user,
      cropId,
      activityType: "pest_check",
      stage: "Early Vegetative Scouting",
      scheduledDate: pestDate,
      status: isEarlyPestDone ? "completed" : "pending",
      completedDate: isEarlyPestDone ? completedMap.get(earlyPestKey) : null
    });

    // Mid-season scout for longer duration crops
    if (harvestDays >= 75) {
      const midPestDate = new Date(sowingDate);
      midPestDate.setDate(midPestDate.getDate() + Math.round(harvestDays * 0.55));
      const midPestKey = "pest_check_canopy & foliage inspection";
      const isMidPestDone = completedMap.has(midPestKey);

      newActivities.push({
        user: crop.user,
        cropId,
        activityType: "pest_check",
        stage: "Canopy & Foliage Inspection",
        scheduledDate: midPestDate,
        status: isMidPestDone ? "completed" : "pending",
        completedDate: isMidPestDone ? completedMap.get(midPestKey) : null
      });
    }

    // 4. Harvest Activity
    const harvestDate = new Date(sowingDate);
    harvestDate.setDate(harvestDate.getDate() + harvestDays);
    const harvestKey = "harvest_maturity & harvesting";
    const isHarvestDone = completedMap.has(harvestKey);

    newActivities.push({
      user: crop.user,
      cropId,
      activityType: "harvest",
      stage: "Maturity & Harvesting",
      scheduledDate: harvestDate,
      status: isHarvestDone ? "completed" : "pending",
      completedDate: isHarvestDone ? completedMap.get(harvestKey) : null
    });

    // Clean existing schedule and insert updated activities with preserved status
    await CropActivity.deleteMany({ cropId });
    const insertedActivities = await CropActivity.insertMany(newActivities);

    // Sync Crop Stage & Status
    if (isHarvestDone) {
      crop.status = "Completed";
      crop.harvestedDate = new Date();
      crop.currentStage = "Maturation";
    } else {
      // Determine stage from completed tasks
      const completedTasks = insertedActivities.filter(a => a.status === "completed");
      if (completedTasks.length > 0) {
        const stageOrder = ["Sowing", "Germination", "Vegetative", "Flowering", "Maturation"];
        let matchedStage = crop.currentStage || "Sowing";
        for (const st of stageOrder) {
          if (completedTasks.some(t => (t.stage || "").toLowerCase().includes(st.toLowerCase()))) {
            matchedStage = st;
          }
        }
        crop.currentStage = matchedStage;
      }
    }

    await crop.save();

    res.json({
      message: "Schedule generated and synchronized successfully",
      activities: insertedActivities
    });

  } catch (error) {
    console.error("Error generating crop schedule:", error);
    res.status(500).json({ message: "Server error generating schedule", error: error.message });
  }
};


// ================= GET ACTIVITIES =================

exports.getCropSchedule = async (req, res) => {
  try {
    const cropId = req.params.cropId;

    const activities = await CropActivity.find({
      cropId,
      user: req.user.id
    }).sort({ scheduledDate: 1 });

    res.json(activities);

  } catch (error) {
    console.error("Error fetching crop schedule:", error);
    res.status(500).json({ message: "Server error" });
  }
};


// ================= COMPLETE / TOGGLE ACTIVITY =================

exports.completeActivity = async (req, res) => {
  try {
    const activity = await CropActivity.findOne({ _id: req.params.id, user: req.user.id });

    if (!activity) {
      return res.status(404).json({ message: "Activity not found" });
    }

    // Toggle completion status
    const isNowCompleted = activity.status !== "completed";
    activity.status = isNowCompleted ? "completed" : "pending";
    activity.completedDate = isNowCompleted ? new Date() : null;
    await activity.save();

    // Synchronize parent crop stage and status
    if (activity.cropId) {
      const crop = await Crop.findById(activity.cropId);
      if (crop) {
        if (activity.activityType === "harvest") {
          if (isNowCompleted) {
            crop.status = "Completed";
            crop.harvestedDate = new Date();
            crop.currentStage = "Maturation";
          } else {
            crop.status = "Active";
            crop.harvestedDate = null;
          }
        } else if (activity.stage && isNowCompleted) {
          const stageKeywords = ["Germination", "Vegetative", "Flowering", "Maturation"];
          for (const kw of stageKeywords) {
            if (activity.stage.toLowerCase().includes(kw.toLowerCase())) {
              crop.currentStage = kw;
              break;
            }
          }
        }
        await crop.save();
      }
    }

    res.json({
      message: `Activity marked as ${activity.status}`,
      activity
    });

  } catch (error) {
    console.error("Error toggling activity:", error);
    res.status(500).json({ message: "Server error" });
  }
};