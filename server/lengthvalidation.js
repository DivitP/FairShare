const LIMITS = {
    username: { min: 1, max: 20 },
    groupName: { min: 1, max: 20 },
    password: { min: 8, max: 128 }
};

function validateLength(value, limits) {
    return (typeof value === "string" && value.length >= limits.min && value.length <= limits.max);
}

module.exports = {LIMITS, validateLength};